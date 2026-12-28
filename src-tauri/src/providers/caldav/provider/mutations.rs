mod series;

use super::super::collection::{Collection, now, same_content, split_id, unsupported, viewer};
use super::super::{DavRequest, PutCondition};
use super::CalDavProvider;
use crate::providers::icalendar::{CalendarResource, CodecError, create_event};
use crate::providers::{
    EventChange, ProviderCredential, ProviderError, ProviderErrorKind, ProviderEvent, SyncReason,
};

pub(super) fn save(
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

pub(super) fn write(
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

pub(super) fn stale() -> ProviderError {
    ProviderError::new(ProviderErrorKind::Conflict, SyncReason::Conflict)
}

pub(super) fn editable(ical: &str) -> Result<CalendarResource<'_>, ProviderError> {
    CalendarResource::parse(ical)
        .ok()
        .filter(CalendarResource::is_editable)
        .ok_or_else(unsupported)
}

impl CalDavProvider {
    pub(super) fn create(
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

    pub(super) fn update(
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

    pub(super) fn remove(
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
}
