use super::*;

#[test]
fn a_newer_edit_waits_for_the_conflict_and_is_what_keeping_local_sends() {
    let (fixture, event) = conflicted();
    fixture.update(&event.id, input(None, "Newer", 10));
    let writes = fixture.google.writes();

    fixture.sync();
    fixture.sync();

    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(summary(&fixture, &event), "Theirs");

    resolve(&fixture, &event, ConflictResolution::KeepLocal);
    fixture.sync();

    assert_eq!(summary(&fixture, &event), "Newer");
    fixture.assert_settled();
}

#[test]
fn a_conflict_does_not_hold_back_other_events() {
    let (fixture, event) = conflicted();
    let other = fixture.create("Other");

    fixture.sync();

    assert_eq!(summary(&fixture, &other), "Other");
    assert_eq!(summary(&fixture, &event), "Theirs");
}

#[test]
fn a_local_edit_invalidates_a_resolution_chosen_before_it() {
    let (fixture, event) = conflicted();
    let (id, stale) = revision(&fixture);

    fixture.delete(&event.id);

    assert!(matches!(
        fixture
            .database
            .with(|connection| conflicts::load_for_resolution(connection, &id, &stale)),
        Err(Error::Conflict)
    ));
}

#[test]
fn a_queued_resolution_that_has_to_wait_sends_later_edits_too() {
    let (fixture, event) = conflicted();
    resolve(&fixture, &event, ConflictResolution::KeepLocal);
    fixture.google.refuse(Some(500));
    fixture.sync();
    fixture.update(&event.id, input(None, "Newer", 10));

    fixture.google.refuse(None);
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.execute("UPDATE calendar_sync_state SET retry_after = NULL");
    fixture.sync();

    assert_eq!(summary(&fixture, &event), "Newer");
    fixture.assert_settled();
}

#[test]
fn a_failed_resolution_keeps_holding_the_event_until_its_retry_succeeds() {
    let (fixture, event) = conflicted();
    resolve(&fixture, &event, ConflictResolution::KeepBoth);
    fixture.google.refuse(Some(400));
    fixture.sync();
    fixture.google.refuse(None);
    fixture.update(&event.id, input(None, "Newer", 10));
    let writes = fixture.google.writes();

    fixture.sync();
    assert_eq!(fixture.google.writes(), writes);

    resolve(&fixture, &event, ConflictResolution::Retry);
    fixture.sync();
    fixture.sync();

    assert_eq!(summary(&fixture, &event), "Newer");
    assert_eq!(fixture.google.remote.lock().unwrap().events.len(), 2);
    fixture.assert_settled();
}
