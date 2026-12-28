mod imported;

use super::*;

#[test]
fn an_event_created_here_can_be_edited_after_it_synchronized() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    fixture.sync();

    fixture.update(&event.id, input(None, "Edited", 11));
    fixture.sync();

    let remote = fixture.google.only_event();
    assert_eq!(remote["id"], remote_id(&event));
    assert_eq!(remote["summary"], "Edited");
    assert_eq!(remote["start"]["dateTime"], "2026-12-14T11:00:00.000Z");
    fixture.assert_settled();
    fixture.sync();
    assert_eq!(fixture.count("SELECT count(*) FROM events"), 1);
}

#[test]
fn a_timed_event_can_become_all_day_and_timed_again() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    fixture.sync();

    let mut all_day = input(None, "Draft", 9);
    all_day.all_day = true;
    all_day.starts_at = "2026-12-14".to_owned();
    all_day.ends_at = "2026-12-15".to_owned();
    fixture.update(&event.id, all_day);
    fixture.sync();

    assert_eq!(fixture.google.only_event()["start"]["date"], "2026-12-14");
    fixture.assert_settled();

    fixture.update(&event.id, input(None, "Draft", 9));
    fixture.sync();

    let remote = fixture.google.only_event();
    assert!(remote["start"].get("date").is_none());
    fixture.assert_settled();
}

#[test]
fn edits_queued_while_a_create_or_update_is_sending_apply_without_a_conflict() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    queued_during_send(&fixture, || {
        fixture.update(&event.id, input(None, "Second", 10));
    });
    fixture.sync();
    assert_eq!(fixture.google.only_event()["summary"], "Second");
    fixture.assert_settled();

    fixture.update(&event.id, input(None, "Third", 10));
    queued_during_send(&fixture, || {
        fixture.update(&event.id, input(None, "Fourth", 11));
    });
    fixture.sync();
    assert_eq!(fixture.google.only_event()["summary"], "Fourth");
    fixture.assert_settled();
}
