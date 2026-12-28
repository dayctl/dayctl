use super::*;

#[test]
fn a_provider_without_conditional_updates_is_read_only() {
    let fixture = fixture(|provider| {
        provider.capabilities = ProviderCapabilities {
            calendar_discovery: true,
            ..ProviderCapabilities::default()
        };
        provider.calendars =
            std::sync::Mutex::new(vec![found("remote-calendar", AccessLevel::Owner)]);
    });
    fixture.sync();
    let event = fixture.events().remove(0);

    assert!(fixture.retitle(&event, "Refused").is_err());
    assert!(
        fixture
            .database
            .with(|connection| events::delete(connection, &event.id))
            .is_err()
    );
    assert_eq!(fixture.count("sync_outbox"), 0);
}

#[test]
fn background_passes_reuse_discovery_until_a_refresh_or_lost_access() {
    let fixture = fixture(|provider| {
        provider.calendars =
            std::sync::Mutex::new(vec![found("remote-calendar", AccessLevel::Writer)]);
    });
    let discoveries = || fixture.remote.calls("discover").len();
    let poll = || fixture.engine.sync_all_connected().unwrap();

    poll();
    assert_eq!(discoveries(), 1);
    poll();
    poll();
    assert_eq!(discoveries(), 1);

    fixture
        .remote
        .provider
        .calendars
        .lock()
        .unwrap()
        .push(found("added", AccessLevel::Reader));
    fixture.sync();
    assert_eq!(discoveries(), 2);
    assert_eq!(fixture.count("calendars WHERE account_id IS NOT NULL"), 2);

    *fixture.remote.provider.pull_error.lock().unwrap() = Some(ProviderErrorKind::Permission);
    poll();
    assert_eq!(discoveries(), 2);
    *fixture.remote.provider.pull_error.lock().unwrap() = None;
    poll();
    assert_eq!(discoveries(), 3);
    poll();
    assert_eq!(discoveries(), 3);
}

#[test]
fn disconnecting_discards_unsent_changes_only_when_their_number_is_confirmed() {
    let fixture = fixture(|_| {});
    fixture.sync();
    let event = fixture.events().remove(0);
    fixture.retitle(&event, "Unsent").unwrap();
    fixture
        .database
        .with(|connection| {
            crate::accounts::repository::update_status(connection, &fixture.account, "revoked")
        })
        .unwrap();

    assert!(matches!(fixture.disconnect(None), Err(Error::Invalid(_))));
    assert!(matches!(
        fixture.disconnect(Some(2)),
        Err(Error::Invalid(_))
    ));
    assert_eq!(fixture.count("sync_outbox"), 1);
    assert_eq!(fixture.events()[0].content.title, "Unsent");

    assert_eq!(fixture.disconnect(Some(1)).unwrap(), (true, true));
    for table in ["accounts", "sync_outbox", "external_event_links", "events"] {
        assert_eq!(fixture.count(table), 0, "{table}");
    }
}
