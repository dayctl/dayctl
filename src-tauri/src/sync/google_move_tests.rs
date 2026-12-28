mod fixture;
pub(super) use fixture::{Fixture, fixture, remote};

use crate::calendars::model::{AccessLevel, ExternalCalendar};
use crate::calendars::repository;

pub(super) const EVENT: &str = "0123456789abcdef0123456789abcdef";
pub(super) const LINK: &str = r#"{"iCalUID":"uid","eventType":"default"}"#;
pub(super) const EVENTS: &str = "SELECT count(*) FROM events WHERE deleted_at IS NULL";

#[test]
fn a_google_event_moves_through_the_provider_and_keeps_its_identity() {
    let fixture = fixture(200, LINK);
    fixture.request_move().unwrap();
    assert_eq!(
        fixture.placement().0,
        fixture.source,
        "not moved before the provider agrees"
    );
    fixture.sync();
    let moves = fixture.moves();
    assert_eq!(moves.len(), 1);
    assert!(moves[0].contains("/calendars/from/events/"));
    assert!(moves[0].contains("destination=to"));
    let (event, link, queued) = fixture.placement();
    assert_eq!(
        (event, link, queued),
        (fixture.destination.clone(), fixture.destination.clone(), 0)
    );
    fixture.sync();
    assert_eq!(
        fixture.moves().len(),
        1,
        "a completed move is never repeated"
    );
}

#[test]
fn a_failed_move_stays_queued_and_the_event_stays_in_its_source_calendar() {
    let fixture = fixture(500, LINK);
    fixture.request_move().unwrap();
    fixture.sync();
    let (event, link, queued) = fixture.placement();
    assert_eq!(
        (event, link),
        (fixture.source.clone(), fixture.source.clone())
    );
    assert!(queued >= 1);
}

#[test]
fn events_with_guests_recurrence_or_other_accounts_are_not_moved() {
    for payload in [
        r#"{"attendees":[{"email":"a@example.com"}]}"#,
        r#"{"recurringEventId":"series"}"#,
        r#"{"eventType":"outOfOffice"}"#,
    ] {
        let fixture = fixture(200, payload);
        assert!(fixture.request_move().is_err(), "{payload}");
        assert_eq!(fixture.placement().2, 0);
    }
}

#[test]
fn a_calendar_only_move_sends_no_update_and_an_edit_goes_first() {
    let alone = fixture(200, LINK);
    alone.request_move().unwrap();
    alone.sync();
    assert!(!alone.sent("PATCH"));

    let edited = fixture(200, LINK);
    edited.save("Renamed", &edited.destination).unwrap();
    edited.sync();
    let methods: Vec<String> = edited
        .seen
        .lock()
        .unwrap()
        .iter()
        .filter(|(method, _)| method != "GET")
        .map(|(method, _)| method.clone())
        .collect();
    assert_eq!(methods, ["PATCH", "POST"]);
}

#[test]
fn repeating_a_move_is_quiet_and_another_destination_waits() {
    let fixture = fixture(500, LINK);
    fixture.request_move().unwrap();
    fixture.request_move().unwrap();
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
    let third = fixture
        .database
        .with(|connection| {
            Ok(connection.query_row(
                "SELECT id FROM calendars WHERE provider_calendar_id = 'third'",
                [],
                |row| row.get::<_, String>(0),
            )?)
        })
        .unwrap();
    let refused = fixture.save("Planning", &third).unwrap_err();
    assert!(format!("{refused:?}").contains("Calendar change pending."));
}

#[test]
fn a_move_recorded_as_a_conflict_recovers_during_automatic_sync() {
    let fixture = fixture(200, LINK);
    fixture.request_move().unwrap();
    fixture.execute(
        "UPDATE sync_outbox SET status = 'conflict';
         INSERT INTO sync_conflicts (id, account_id, calendar_id, event_id, local_value,
         remote_value, remote_etag, created_at, updated_at)
         SELECT '00000000-0000-0000-0000-000000000001', account_id, calendar_id, event_id, '{}', '{}', 'one', 'now', 'now'
         FROM sync_outbox",
    );
    fixture.sync();
    assert_eq!(fixture.placement().0, fixture.destination);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
}

#[test]
fn a_move_google_already_applied_completes_from_the_destination() {
    let fixture = fixture(404, LINK);
    fixture.request_move().unwrap();
    fixture.sync();
    assert_eq!(fixture.placement().0, fixture.destination);
    assert_eq!(fixture.count(EVENTS), 1);
}

#[test]
fn a_different_event_with_the_same_id_is_not_adopted() {
    let fixture = fixture(404, r#"{"iCalUID":"other","eventType":"default"}"#);
    fixture.request_move().unwrap();
    fixture.sync();
    assert_eq!(fixture.placement().0, fixture.source);
    assert_eq!(
        fixture.count("SELECT count(*) FROM sync_outbox WHERE status = 'failed'"),
        1
    );
}

#[test]
fn syncing_both_calendars_during_an_unfinished_move_keeps_one_event() {
    let fixture = fixture(500, LINK);
    fixture.request_move().unwrap();
    fixture.sync();
    fixture.sync();
    assert_eq!(fixture.count(EVENTS), 1);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
}

#[test]
fn a_calendar_gone_from_google_becomes_read_only_and_keeps_pending_changes() {
    let fixture = fixture(200, LINK);
    fixture.request_move().unwrap();
    fixture
        .database
        .with(|connection| {
            let remaining = ExternalCalendar {
                provider_calendar_id: "from".to_owned(),
                name: "from".to_owned(),
                access_level: AccessLevel::Writer,
                color: None,
                rename_scope: None,
            };
            repository::sync_external(connection, &fixture.account, vec![remaining])
        })
        .unwrap();
    assert_eq!(
        fixture.count(
            "SELECT count(*) FROM calendars WHERE provider_calendar_id = 'to'
             AND access_level = 'reader' AND sync_enabled = 0"
        ),
        1
    );
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
}

#[test]
fn an_unfinished_move_reports_its_destination() {
    let fixture = fixture(500, LINK);
    fixture.request_move().unwrap();
    let listed = fixture
        .database
        .with(crate::events::repository::list)
        .unwrap();
    assert_eq!(
        listed[0].moving_to.as_deref(),
        Some(fixture.destination.as_str())
    );
}
