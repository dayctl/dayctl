use super::*;

pub(super) struct FakeProvider;
pub(super) struct FakeResolver {
    pub(super) provider: FakeProvider,
}

impl ProviderResolver for FakeResolver {
    fn resolve(
        &self,
        identity: &ProviderAccountIdentity,
    ) -> std::result::Result<&dyn CalendarProvider, ProviderError> {
        if identity.provider == ProviderId::Caldav
            && identity.authority.as_deref() == Some("https://dav.example")
        {
            Ok(&self.provider)
        } else {
            Err(ProviderError::new(
                ProviderErrorKind::Unavailable,
                SyncReason::Unavailable,
            ))
        }
    }
}

impl CalendarProvider for FakeProvider {
    fn id(&self) -> ProviderId {
        ProviderId::Caldav
    }
    fn availability(&self) -> ProviderAvailability {
        ProviderAvailability {
            available: true,
            reason: None,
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
        Ok(Vec::new())
    }
    fn synchronize_page(
        &self,
        _: &mut ProviderCredential,
        _: &str,
        _: Option<&SyncCursor>,
        page: Option<&str>,
        _: bool,
    ) -> std::result::Result<SyncPage, ProviderError> {
        if page.is_some() {
            return Ok(SyncPage {
                events: Vec::new(),
                next_page: None,
                next_cursor: Some(SyncCursor("fake-cursor".into())),
                default_reminders: None,
                rejected: Vec::new(),
            });
        }
        Ok(SyncPage {
            events: vec![ProviderEvent {
                provider_event_id: "fake-event-1".into(),
                etag: Some("etag-1".into()),
                provider_payload: "{\"id\":\"fake-event-1\"}".into(),
                event: Some(EventInput {
                    title: "Fake provider event".into(),
                    starts_at: "2026-12-11T09:00:00Z".into(),
                    ends_at: "2026-12-11T10:00:00Z".into(),
                    ..EventInput::default()
                }),
                deleted: false,
                recurrence: None,
                created_at: None,
                updated_at: None,
            }],
            next_page: None,
            next_cursor: Some(SyncCursor("fake-cursor".into())),
            default_reminders: None,
            rejected: Vec::new(),
        })
    }
    fn decode_mutation(&self, raw: &str) -> std::result::Result<StoredMutationV1, ProviderError> {
        crate::providers::StoredMutation::decode(raw)
            .ok()
            .and_then(|decoded| match decoded {
                crate::providers::DecodedMutation::Versioned(mutation) => Some(*mutation),
                _ => None,
            })
            .ok_or(ProviderError::new(
                ProviderErrorKind::MalformedResponse,
                SyncReason::Unavailable,
            ))
    }
    fn create_event(
        &self,
        _: &mut ProviderCredential,
        _: &str,
        _: &EventChange,
        _: Option<&EventChange>,
        _: &str,
    ) -> std::result::Result<ProviderEvent, ProviderError> {
        Err(ProviderError::new(
            ProviderErrorKind::Unavailable,
            SyncReason::Unavailable,
        ))
    }
    fn update_event(
        &self,
        _: &mut ProviderCredential,
        _: &str,
        _: &str,
        _: &EventChange,
        _: &str,
    ) -> std::result::Result<ProviderEvent, ProviderError> {
        Err(ProviderError::new(
            ProviderErrorKind::Unavailable,
            SyncReason::Unavailable,
        ))
    }
    fn delete_event(
        &self,
        _: &mut ProviderCredential,
        _: &str,
        _: &str,
        _: &str,
    ) -> std::result::Result<Option<String>, ProviderError> {
        Err(ProviderError::new(
            ProviderErrorKind::Unavailable,
            SyncReason::Unavailable,
        ))
    }
    fn inspect_event(
        &self,
        _: &mut ProviderCredential,
        _: &str,
        _: &str,
    ) -> std::result::Result<Option<ProviderEvent>, ProviderError> {
        Ok(None)
    }
    fn decode_event_snapshot(&self, _: &str) -> std::result::Result<ProviderEvent, ProviderError> {
        Err(ProviderError::new(
            ProviderErrorKind::MalformedResponse,
            SyncReason::Unavailable,
        ))
    }
    fn invalidate_credentials(&self, _: &ProviderAccountIdentity) {}
    fn disconnect(&self, _: &ProviderAccountIdentity) -> std::result::Result<bool, ProviderError> {
        Ok(true)
    }
}
