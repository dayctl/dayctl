use super::super::*;
use super::{FakeProvider, event, failure};
use std::sync::Mutex;

pub struct FakeResolver {
    pub provider: FakeProvider,
}

impl FakeResolver {
    pub fn new(id: ProviderId) -> Self {
        Self {
            provider: FakeProvider {
                id,
                capabilities: ProviderCapabilities {
                    conditional_updates: true,
                    ..id.capabilities()
                },
                calendars: Mutex::default(),
                events: Mutex::new(vec![event("fake-event-1", "etag-1", "Fake provider event")]),
                masters: Mutex::default(),
                calls: Mutex::default(),
                pull_error: Mutex::default(),
                rename_error: Mutex::default(),
            },
        }
    }

    pub fn calls(&self, prefix: &str) -> Vec<String> {
        let calls = self.provider.calls.lock().unwrap();
        calls
            .iter()
            .filter(|call| call.starts_with(prefix))
            .cloned()
            .collect()
    }
}

pub struct NoAdapter;

impl ProviderResolver for NoAdapter {
    fn resolve(
        &self,
        _identity: &ProviderAccountIdentity,
    ) -> std::result::Result<&dyn CalendarProvider, ProviderError> {
        Err(failure(ProviderErrorKind::Unavailable))
    }
}

impl ProviderResolver for FakeResolver {
    fn resolve(
        &self,
        identity: &ProviderAccountIdentity,
    ) -> std::result::Result<&dyn CalendarProvider, ProviderError> {
        if identity.provider == self.provider.id
            && identity.authority.as_deref() == Some("https://dav.example")
        {
            Ok(&self.provider)
        } else {
            Err(failure(ProviderErrorKind::Unavailable))
        }
    }
}
