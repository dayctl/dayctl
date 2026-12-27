use chrono::Utc;
use reqwest::Url;

use super::collection::{Collection, Payload, now, same_content, split_id, unsupported, viewer};
use super::discovery::DiscoveryError;
use super::inventory::Cursor;
use super::{CalDavTransport, DavRequest, PutCondition, discover};
use crate::providers::icalendar::{CalendarResource, CodecError, create_event};
use crate::providers::{
    CalendarProvider, DecodedMutation, EventChange, ProviderAccountIdentity, ProviderAvailability,
    ProviderCalendar, ProviderCapabilities, ProviderCredential, ProviderError, ProviderErrorKind,
    ProviderEvent, ProviderId, SeriesOperation, SeriesScope, StoredMutation, StoredMutationV1,
    SyncCursor, SyncPage, SyncReason,
};

#[derive(Default)]
pub struct CalDavProvider {
    #[cfg(test)]
    pub(crate) loopback: Option<CalDavTransport>,
    #[cfg(test)]
    pub(crate) rediscover: bool,
}

impl CalDavProvider {
    fn transport(&self, credential: &ProviderCredential) -> Result<CalDavTransport, ProviderError> {
        #[cfg(test)]
        if let Some(transport) = &self.loopback {
            return Ok(transport.clone());
        }

        CalDavTransport::new(credential.server())
    }

    fn collection(
        &self,
        credential: &ProviderCredential,
        calendar_id: &str,
    ) -> Result<Collection, ProviderError> {
        let transport = self.transport(credential)?;
        let url = Url::parse(calendar_id).map_err(|_| unsupported())?;

        transport.endpoint().validate_target(&url)?;

        Ok(Collection {
            transport,
            url,
            username: credential.subject().to_owned(),
            password: credential.secret().to_owned(),
        })
    }

    fn current(
        &self,
        collection: &Collection,
        id: &str,
    ) -> Result<(String, String), ProviderError> {
        collection.fetch(split_id(id).0)?.ok_or_else(|| {
            ProviderError::new(ProviderErrorKind::MissingResource, SyncReason::NotFound)
        })
    }
}

fn editable(ical: &str) -> Result<CalendarResource<'_>, ProviderError> {
    CalendarResource::parse(ical)
        .ok()
        .filter(CalendarResource::is_editable)
        .ok_or_else(unsupported)
}

fn save(
    collection: &Collection,
    id: &str,
    edited: Result<CalendarResource<'_>, CodecError>,
    etag: &str,
) -> Result<(), ProviderError> {
    let edited = edited.map_err(|_| unsupported())?;

    collection.put(
        split_id(id).0,
        &edited.serialize(),
        PutCondition::Update(etag),
    )
}

fn write(
    collection: &Collection,
    id: &str,
    change: &EventChange,
    ical: &str,
    etag: &str,
) -> Result<(), ProviderError> {
    let resource = editable(ical)?;
    let edited = match split_id(id).1 {
        Some(day) => resource.edit_occurrence(day, viewer(), change, now()),
        None => resource.edit_event(change, now()),
    };

    save(collection, id, edited, etag)
}

fn stale() -> ProviderError {
    ProviderError::new(ProviderErrorKind::Conflict, SyncReason::Conflict)
}

impl CalendarProvider for CalDavProvider {
    fn id(&self) -> ProviderId {
        ProviderId::Caldav
    }

    fn availability(&self) -> ProviderAvailability {
        let available = cfg!(any(target_os = "macos", test));

        ProviderAvailability {
            available,
            reason: (!available).then_some("CalDAV is supported on macOS only."),
        }
    }

    fn capabilities(&self) -> ProviderCapabilities {
        ProviderCapabilities {
            calendar_discovery: true,
            incremental_sync: true,
            conditional_updates: true,
            conditional_deletes: true,
            idempotent_creation: true,
        }
    }

    fn authenticate(
        &self,
        account: &ProviderAccountIdentity,
        supplied: Option<&str>,
    ) -> Result<ProviderCredential, ProviderError> {
        let password = match supplied {
            Some(password) => password.to_owned(),
            #[cfg(target_os = "macos")]
            None => crate::accounts::caldav::password(account)?,
            #[cfg(not(target_os = "macos"))]
            None => {
                return Err(ProviderError::new(
                    ProviderErrorKind::Unavailable,
                    SyncReason::Unavailable,
                ));
            }
        };

        Ok(
            ProviderCredential::new(&account.account_id, &account.subject, password)
                .with_server(account.authority.as_deref().unwrap_or_default()),
        )
    }

    fn discover_calendars(
        &self,
        credential: &mut ProviderCredential,
    ) -> Result<Vec<ProviderCalendar>, ProviderError> {
        #[cfg(test)]
        if !self.rediscover {
            return Ok(Vec::new());
        }

        let transport = self.transport(credential)?;

        discover(&transport, credential.subject(), credential.secret())
            .map_err(DiscoveryError::into_provider)
    }

    fn rename_calendar(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        _scope: crate::calendars::model::RenameScope,
        name: &str,
    ) -> Result<(), ProviderError> {
        let collection = self.collection(credential, calendar_id)?;

        collection.login().set_displayname(&collection.url, name)
    }

    fn synchronize_page(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        cursor: Option<&SyncCursor>,
        _page: Option<&str>,
        _free_busy: bool,
    ) -> Result<SyncPage, ProviderError> {
        let month = Utc::now().format("%Y-%m").to_string();
        let previous = match cursor {
            Some(cursor) => serde_json::from_str::<Cursor>(&cursor.0)
                .ok()
                .filter(|cursor| cursor.month == month)
                .ok_or_else(|| {
                    ProviderError::new(ProviderErrorKind::CursorExpired, SyncReason::CursorExpired)
                })?,
            None => Cursor::of_month(month),
        };
        let delta = self.collection(credential, calendar_id)?.delta(previous)?;
        let next = serde_json::to_string(&delta.cursor)
            .map_err(|_| ProviderError::malformed(SyncReason::InvalidJson))?;

        Ok(SyncPage {
            events: delta.events,
            next_page: None,
            next_cursor: Some(SyncCursor(next)),
            default_reminders: None,
            rejected: delta.rejected,
        })
    }

    fn decode_mutation(&self, raw: &str) -> Result<StoredMutationV1, ProviderError> {
        match StoredMutation::decode(raw) {
            Ok(DecodedMutation::Versioned(mutation)) => Ok(*mutation),
            _ => Err(ProviderError::malformed(SyncReason::InvalidJson)),
        }
    }

    fn create_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        change: &EventChange,
        sent: Option<&EventChange>,
        idempotency_key: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        let collection = self.collection(credential, calendar_id)?;
        let id = idempotency_key.replace('-', "");
        let resource = create_event(&id, change.event.clone(), change.recurrence.as_ref(), now())
            .map_err(|_| unsupported())?;

        match collection.put(&id, &resource.serialize(), PutCondition::Create) {
            Ok(()) => collection.saved(&id),
            Err(error) if error.kind == ProviderErrorKind::Conflict => {
                let (ical, etag) = collection.fetch(&id)?.ok_or(error)?;
                let existing = CalendarResource::parse(&ical).map_err(|_| unsupported())?;
                let changed =
                    ProviderError::new(ProviderErrorKind::Conflict, SyncReason::RemoteChanged);
                if existing.uid().as_deref() != Some(&id) {
                    return Err(changed);
                }
                let content = existing
                    .single_event_input_in(viewer())
                    .map_err(|_| unsupported())?;
                if !same_content(&content, &change.event) {
                    if !sent.is_some_and(|sent| same_content(&content, &sent.event)) {
                        return Err(changed);
                    }
                    write(&collection, &id, change, &ical, &etag)?;
                }
                collection.saved(&id)
            }
            Err(error) => Err(error),
        }
    }

    fn update_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        change: &EventChange,
        if_match: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        let collection = self.collection(credential, calendar_id)?;
        let (ical, etag) = self.current(&collection, event_id)?;

        if etag != if_match {
            return Err(stale());
        }

        write(&collection, event_id, change, &ical, &etag)?;
        collection.saved(event_id)
    }

    fn change_series(
        &self,
        credential: &mut ProviderCredential,
        operation: SeriesOperation<'_>,
        _save: &mut dyn FnMut(&str) -> bool,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        if operation.series.scope != SeriesScope::Series {
            return Err(unsupported());
        }

        let (name, _) = split_id(operation.instance_id);

        let Some(change) = operation.change else {
            self.delete_event(credential, operation.calendar_id, name, operation.if_match)?;
            return Ok(None);
        };
        let collection = self.collection(credential, operation.calendar_id)?;
        let (ical, etag) = self.current(&collection, name)?;

        if etag != operation.if_match {
            return collection
                .inspect(operation.instance_id)?
                .filter(|found| {
                    found
                        .event
                        .as_ref()
                        .is_some_and(|content| same_content(content, &change.event))
                })
                .map(Some)
                .ok_or_else(stale);
        }

        let edited = editable(&ical)?.edit_series(
            viewer(),
            change,
            &operation.series.previous_starts_at,
            operation.series.rules.as_deref(),
            now(),
        );
        save(&collection, name, edited, &etag)?;
        collection.inspect(operation.instance_id)
    }

    fn find_occurrence(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        series_id: &str,
        original: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        let day: String = original
            .chars()
            .filter(char::is_ascii_digit)
            .take(8)
            .collect();

        self.collection(credential, calendar_id)?
            .inspect(&format!("{series_id}#{day}"))
    }

    fn delete_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        if_match: &str,
    ) -> Result<Option<String>, ProviderError> {
        let collection = self.collection(credential, calendar_id)?;

        if let (name, Some(day)) = split_id(event_id) {
            let (ical, etag) = self.current(&collection, name)?;
            if etag != if_match {
                return Err(stale());
            }
            let edited = editable(&ical)?.remove_occurrence(day, viewer(), now());
            save(&collection, name, edited, &etag)?;
            return Ok(collection.fetch(name)?.map(|(_, etag)| etag));
        }

        let response = collection.login().send(
            &collection.resource(event_id)?,
            DavRequest::Delete { etag: if_match },
        )?;

        if matches!(response.status, 404 | 410) {
            return Ok(None);
        }

        response.ensure_success().map(|_| None)
    }

    fn inspect_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        self.collection(credential, calendar_id)?.inspect(event_id)
    }

    fn decode_event_snapshot(&self, raw: &str) -> Result<ProviderEvent, ProviderError> {
        let payload: Payload = serde_json::from_str(raw)
            .map_err(|_| ProviderError::malformed(SyncReason::InvalidJson))?;

        Ok(ProviderEvent {
            provider_event_id: "snapshot".to_owned(),
            etag: None,
            provider_payload: raw.to_owned(),
            event: Some(payload.event),
            deleted: false,
            recurrence: None,
            created_at: None,
            updated_at: None,
        })
    }

    fn invalidate_credentials(&self, _identity: &ProviderAccountIdentity) {}

    fn disconnect(&self, identity: &ProviderAccountIdentity) -> Result<bool, ProviderError> {
        #[cfg(target_os = "macos")]
        {
            let started = std::time::Instant::now();
            let result = crate::accounts::caldav::forget(identity);
            crate::accounts::disconnect_diagnostics::stage(
                "keychain_removal",
                started,
                if result.is_ok() { "ok" } else { "failed" },
            );
            result?;
        }
        #[cfg(not(target_os = "macos"))]
        let _ = identity;

        Ok(true)
    }
}
