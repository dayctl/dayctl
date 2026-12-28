mod responses;
pub(super) use responses::event;
use responses::failure;

mod resolver;
pub(super) use resolver::{FakeResolver, NoAdapter};

use std::sync::Mutex;

use super::*;
use crate::calendars::model::RenameScope;

pub(super) struct FakeProvider {
    pub(super) id: ProviderId,
    pub(super) capabilities: ProviderCapabilities,
    pub(super) calendars: Mutex<Vec<ProviderCalendar>>,
    pub(super) events: Mutex<Vec<ProviderEvent>>,
    pub(super) masters: Mutex<Vec<ProviderEvent>>,
    pub(super) calls: Mutex<Vec<String>>,
    pub(super) pull_error: Mutex<Option<ProviderErrorKind>>,
    pub(super) rename_error: Mutex<Option<ProviderErrorKind>>,
}

impl FakeProvider {
    fn record(&self, call: String) {
        self.calls.lock().unwrap().push(call);
    }

    fn written(&self, id: &str, change: &EventChange) -> ProviderEvent {
        let mut events = self.events.lock().unwrap();
        let etag = format!("written-{}", self.calls.lock().unwrap().len());
        let mut stored = event(id, &etag, &change.event.title);
        stored.event = Some(change.event.clone());
        if let Some(previous) = events.iter().find(|event| event.provider_event_id == id) {
            stored.provider_payload = previous.provider_payload.clone();
        }
        events.retain(|event| event.provider_event_id != id);
        events.push(stored.clone());
        stored
    }

    fn check(&self, id: &str, if_match: &str) -> std::result::Result<(), ProviderError> {
        let events = self.events.lock().unwrap();
        let current = events
            .iter()
            .find(|event| event.provider_event_id == id)
            .ok_or(failure(ProviderErrorKind::MissingResource))?;
        if current.etag.as_deref() == Some(if_match) {
            Ok(())
        } else {
            Err(failure(ProviderErrorKind::Conflict))
        }
    }
}

impl CalendarProvider for FakeProvider {
    fn id(&self) -> ProviderId {
        self.id
    }
    fn availability(&self) -> ProviderAvailability {
        ProviderAvailability {
            available: true,
            reason: None,
        }
    }
    fn capabilities(&self) -> ProviderCapabilities {
        self.capabilities
    }
    fn authenticate(
        &self,
        identity: &ProviderAccountIdentity,
        supplied: Option<&str>,
    ) -> std::result::Result<ProviderCredential, ProviderError> {
        Ok(ProviderCredential::new(
            &identity.account_id,
            &identity.subject,
            supplied.unwrap_or("fake-credential").to_owned(),
        ))
    }
    fn discover_calendars(
        &self,
        _: &mut ProviderCredential,
    ) -> std::result::Result<Vec<ProviderCalendar>, ProviderError> {
        self.record("discover".into());
        Ok(self.calendars.lock().unwrap().clone())
    }
    fn rename_calendar(
        &self,
        _: &mut ProviderCredential,
        calendar_id: &str,
        _: RenameScope,
        name: &str,
    ) -> std::result::Result<(), ProviderError> {
        self.record(format!("rename {calendar_id} {name}"));
        if let Some(kind) = *self.rename_error.lock().unwrap() {
            return Err(failure(kind));
        }
        for calendar in self.calendars.lock().unwrap().iter_mut() {
            if calendar.provider_calendar_id == calendar_id {
                calendar.name = name.to_owned();
            }
        }
        Ok(())
    }
    fn synchronize_page(
        &self,
        _: &mut ProviderCredential,
        _: &str,
        _: Option<&SyncCursor>,
        _: Option<&str>,
        _: bool,
    ) -> std::result::Result<SyncPage, ProviderError> {
        if let Some(kind) = *self.pull_error.lock().unwrap() {
            return Err(failure(kind));
        }
        Ok(SyncPage {
            replaced_series: Vec::new(),
            events: self.events.lock().unwrap().clone(),
            next_page: None,
            next_cursor: Some(SyncCursor("fake-cursor".into())),
            default_reminders: None,
            rejected: Vec::new(),
        })
    }
    fn decode_mutation(&self, raw: &str) -> std::result::Result<StoredMutationV1, ProviderError> {
        match crate::providers::StoredMutation::decode(raw) {
            Ok(crate::providers::DecodedMutation::Versioned(mutation)) => Ok(*mutation),
            _ => Err(failure(ProviderErrorKind::MalformedResponse)),
        }
    }
    fn create_event(
        &self,
        _: &mut ProviderCredential,
        _: &str,
        change: &EventChange,
        _: Option<&EventChange>,
        _: &str,
    ) -> std::result::Result<ProviderEvent, ProviderError> {
        self.record(format!("create {}", change.event.title));
        Ok(self.written("assigned-by-server", change))
    }
    fn update_event(
        &self,
        _: &mut ProviderCredential,
        _: &str,
        id: &str,
        change: &EventChange,
        if_match: &str,
    ) -> std::result::Result<ProviderEvent, ProviderError> {
        self.record(format!("update {id} {if_match}"));
        self.check(id, if_match)?;
        Ok(self.written(id, change))
    }
    fn delete_event(
        &self,
        _: &mut ProviderCredential,
        _: &str,
        id: &str,
        if_match: &str,
    ) -> std::result::Result<Option<String>, ProviderError> {
        self.record(format!("delete {id} {if_match}"));
        self.check(id, if_match)?;
        let mut events = self.events.lock().unwrap();
        events.retain(|event| event.provider_event_id != id);
        Ok(None)
    }
    fn inspect_event(
        &self,
        _: &mut ProviderCredential,
        _: &str,
        id: &str,
    ) -> std::result::Result<Option<ProviderEvent>, ProviderError> {
        let events = self.events.lock().unwrap();
        let masters = self.masters.lock().unwrap();
        Ok(events
            .iter()
            .chain(masters.iter())
            .find(|event| event.provider_event_id == id)
            .cloned())
    }
    fn decode_event_snapshot(&self, _: &str) -> std::result::Result<ProviderEvent, ProviderError> {
        Err(failure(ProviderErrorKind::MalformedResponse))
    }
    fn invalidate_credentials(&self, _: &ProviderAccountIdentity) {}
    fn disconnect(&self, _: &ProviderAccountIdentity) -> std::result::Result<bool, ProviderError> {
        Ok(true)
    }
}
