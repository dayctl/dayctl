use super::*;

#[test]
fn read_only_calendars_and_other_calendars_are_refused() {
    let fixture = Fixture::new();
    fixture
        .google
        .seed(json!({"id": "one", "summary": "Shared"}));
    fixture.sync();
    let event = fixture.imported("Shared");
    let writes = fixture.google.writes();
    let update = |content: EventInput| {
        fixture
            .database
            .with(|connection| repository::update(connection, &event.id, content))
    };

    assert!(update(input(Some("local-personal"), "Moved", 9)).is_err());
    for level in ["reader", "freeBusyReader"] {
        fixture.execute(&format!(
            "UPDATE calendars SET access_level = '{level}' WHERE source = 'google'"
        ));
        assert!(update(input(None, "Changed", 9)).is_err());
        assert!(
            fixture
                .database
                .with(|connection| repository::delete(connection, &event.id))
                .is_err()
        );
    }

    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(fixture.imported("Shared").calendar_id, fixture.calendar);
}

#[test]
fn events_google_protects_cannot_be_changed_in_a_writable_calendar() {
    let fixture = Fixture::new();
    for event in [
        json!({"id": "invited", "summary": "Invited", "organizer": {"email": "o@example.com"}}),
        json!({"id": "locked", "summary": "Locked", "locked": true}),
        json!({"id": "birthday", "summary": "Birthday", "eventType": "birthday"}),
        json!({"id": "guests", "summary": "Guests", "guestsCanModify": true,
            "organizer": {"email": "o@example.com"}}),
    ] {
        fixture.google.seed(event);
    }
    fixture.sync();

    for title in ["Invited", "Locked", "Birthday"] {
        let event = fixture.imported(title);
        assert!(event.read_only, "{title}");
        let result = fixture.database.with(|connection| {
            repository::update(connection, &event.id, input(None, "Changed", 9))
        });
        assert!(result.is_err(), "{title}");
    }
    assert!(!fixture.imported("Guests").read_only);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);

    fixture.delete(&fixture.imported("Invited").id);
}

#[test]
fn a_temporary_failure_keeps_the_edit_and_sends_it_later() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    fixture.sync();

    fixture.google.refuse(Some(500));
    fixture.update(&event.id, input(None, "Edited", 9));
    fixture.sync();
    fixture.sync();
    assert_eq!(fixture.imported("Edited").id, event.id);
    assert_eq!(fixture.google.only_event()["summary"], "Draft");
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);

    fixture.google.refuse(None);
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.sync();
    assert_eq!(fixture.google.only_event()["summary"], "Edited");
    fixture.assert_settled();
}

#[test]
fn a_permission_rejected_edit_stays_local_as_an_actionable_failure() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    fixture.sync();

    fixture.google.refuse(Some(403));
    fixture.update(&event.id, input(None, "Edited", 9));
    fixture.sync();

    assert_eq!(fixture.imported("Edited").id, event.id);
    assert_eq!(fixture.google.only_event()["summary"], "Draft");
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
    assert_eq!(
        fixture.count("SELECT count(*) FROM sync_outbox WHERE status = 'failed'"),
        1
    );
}

#[test]
fn a_rejected_create_is_sent_again_with_the_next_edit() {
    let fixture = Fixture::new();
    fixture.google.refuse(Some(400));
    let event = fixture.create("Draft");
    fixture.sync();

    fixture.google.refuse(None);
    fixture.update(&event.id, input(None, "Edited", 9));
    fixture.sync();

    assert_eq!(fixture.google.only_event()["summary"], "Edited");
    fixture.assert_settled();
}
