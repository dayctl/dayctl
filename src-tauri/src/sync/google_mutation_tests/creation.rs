use super::*;

#[test]
fn a_create_or_update_whose_response_was_lost_does_not_lose_or_conflict() {
    let fixture = Fixture::new();
    fixture.google.remote.lock().unwrap().lose_responses = true;
    let event = fixture.create("Draft");
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    fixture.update(&event.id, input(None, "Edited", 9));
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.sync();
    assert_eq!(fixture.google.only_event()["summary"], "Edited");
    fixture.assert_settled();

    fixture.update(&event.id, input(None, "Again", 9));
    fixture.google.seed(json!({"id": remote_id(&event), "summary": "Again",
        "start": {"dateTime": "2026-12-14T09:00:00Z"}, "end": {"dateTime": "2026-12-14T10:00:00Z"}}));
    fixture.sync();
    fixture.assert_settled();
}

#[test]
fn a_create_whose_response_was_lost_is_not_imported_twice() {
    let fixture = Fixture::new();
    fixture.google.remote.lock().unwrap().lose_responses = true;
    let event = fixture.create("Draft");
    fixture.sync();
    assert_eq!(fixture.count("SELECT count(*) FROM events"), 1);

    fixture.google.remote.lock().unwrap().lose_responses = false;
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.sync();

    assert_eq!(fixture.google.only_event()["id"], remote_id(&event));
    assert_eq!(fixture.count("SELECT count(*) FROM events"), 1);
    fixture.assert_settled();
}

fn changed_before_confirmation(fixture: &Fixture) -> Event {
    fixture.google.remote.lock().unwrap().lose_responses = true;
    let event = fixture.create("Draft");
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    let mut remote = fixture.google.event(&remote_id(&event));
    remote["summary"] = json!("Changed in Google");
    fixture.google.seed(remote);
    event
}

fn retry(fixture: &Fixture) {
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.sync();
}

#[test]
fn a_retried_create_never_overwrites_a_change_made_in_google() {
    let fixture = Fixture::new();
    let event = changed_before_confirmation(&fixture);
    fixture.update(&event.id, input(None, "Edited here", 9));
    let writes = fixture.google.writes();

    retry(&fixture);
    retry(&fixture);

    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(
        fixture.google.event(&remote_id(&event))["summary"],
        "Changed in Google"
    );
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
    assert_eq!(fixture.count("SELECT count(*) FROM events"), 1);
}

#[test]
fn a_delete_after_an_unconfirmed_create_does_not_remove_a_changed_event() {
    let fixture = Fixture::new();
    let event = changed_before_confirmation(&fixture);
    fixture.delete(&event.id);

    retry(&fixture);
    retry(&fixture);

    assert_eq!(
        fixture.google.event(&remote_id(&event))["summary"],
        "Changed in Google"
    );
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
}

#[test]
fn later_edits_reach_an_unchanged_unconfirmed_create() {
    let fixture = Fixture::new();
    fixture.google.remote.lock().unwrap().lose_responses = true;
    let event = fixture.create("Draft");
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    fixture.update(&event.id, input(None, "Second", 9));
    fixture.update(&event.id, input(None, "Third", 11));

    retry(&fixture);

    assert_eq!(fixture.google.only_event()["summary"], "Third");
    fixture.assert_settled();
}

#[test]
fn an_event_that_only_shares_the_id_is_left_alone() {
    let fixture = Fixture::new();
    let event = fixture.create("Mine");
    fixture
        .google
        .seed(json!({"id": remote_id(&event), "summary": "Somebody else's"}));

    fixture.sync();

    assert_eq!(fixture.google.writes(), 0);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
}

#[test]
fn a_new_event_still_needs_a_title() {
    let fixture = Fixture::new();

    let created = fixture
        .database
        .with(|connection| repository::create(connection, input(Some(&fixture.calendar), " ", 9)));

    assert!(created.is_err());
}

#[test]
fn a_create_refused_as_a_duplicate_is_retried_rather_than_put_in_conflict() {
    let fixture = Fixture::new();
    fixture.google.refuse(Some(409));
    fixture.create("Draft");
    fixture.sync();
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);

    fixture.google.refuse(None);
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.sync();

    assert_eq!(fixture.google.only_event()["summary"], "Draft");
    fixture.assert_settled();
}
