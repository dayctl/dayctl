use super::*;

#[test]
fn an_imported_event_is_edited_in_place_and_keeps_fields_managed_by_google() {
    let fixture = Fixture::new();
    fixture.google.seed(
        json!({"id": "imported", "summary": "Sync", "organizer": {"self": true},
        "attendees": [{"email": "a@example.com"}], "colorId": "5"}),
    );
    fixture.sync();
    let event = fixture.imported("Sync");
    assert!(!event.read_only);

    let mut content = input(None, "Planning", 13);
    content.location = Some("Room".to_owned());
    content.description = Some("Agenda".to_owned());
    fixture.update(&event.id, content);
    fixture.sync();
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
    fixture.sync();

    let remote = fixture.google.only_event();
    assert_eq!(remote["id"], "imported");
    assert_eq!(remote["summary"], "Planning");
    assert_eq!(remote["location"], "Room");
    assert_eq!(remote["description"], "Agenda");
    assert_eq!(remote["colorId"], "5");
    assert_eq!(remote["attendees"][0]["email"], "a@example.com");
    assert_eq!(fixture.imported("Planning").id, event.id);
    assert_eq!(fixture.count("SELECT count(*) FROM events"), 1);
    fixture.assert_settled();

    fixture.delete(&event.id);
    fixture.sync();
    assert!(fixture.google.remote.lock().unwrap().events.is_empty());
    fixture.assert_settled();
}

#[test]
fn an_imported_event_with_a_lost_update_response_reconciles_without_a_creation_marker() {
    let fixture = Fixture::new();
    fixture
        .google
        .seed(json!({"id": "imported", "summary": "Sync"}));
    fixture.sync();
    let event = fixture.imported("Sync");
    let mut local = event.content.clone();
    local.title = "Planning".to_owned();
    fixture.update(&event.id, local);
    fixture.google.remote.lock().unwrap().lose_responses = true;
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    fixture.sync();

    assert_eq!(fixture.google.only_event()["summary"], "Planning");
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
    fixture.assert_settled();
}

#[test]
fn independent_google_field_changes_rebase_without_conflict() {
    let fixture = Fixture::new();
    fixture.google.seed(
        json!({"id": "imported", "iCalUID": "identity", "summary": "Sync", "location": "Home"}),
    );
    fixture.sync();
    let event = fixture.imported("Sync");
    let mut local = event.content.clone();
    local.title = "Planning".to_owned();
    fixture.update(&event.id, local);
    {
        let mut remote = fixture.google.remote.lock().unwrap();
        let event = remote.events.get_mut("imported").unwrap();
        event["location"] = json!("Office");
        event["etag"] = json!("\"remote-edit\"");
    }

    fixture.sync();
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
    fixture.sync();

    let remote = fixture.google.event("imported");
    assert_eq!(remote["summary"], "Planning");
    assert_eq!(remote["location"], "Office");
    assert_eq!(
        fixture.imported("Planning").content.location.as_deref(),
        Some("Office")
    );
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
    fixture.assert_settled();
}

#[test]
fn editing_one_instance_of_a_recurring_event_leaves_the_others() {
    let fixture = Fixture::new();
    for (id, title) in [("series_1", "First"), ("series_2", "Second")] {
        fixture
            .google
            .seed(json!({"id": id, "summary": title, "recurringEventId": "series"}));
    }
    fixture.sync();

    let first = fixture.imported("First");
    fixture.update(&first.id, input(None, "Moved", 15));
    fixture.sync();
    assert_eq!(fixture.google.event("series_1")["summary"], "Moved");
    assert_eq!(
        fixture.google.event("series_1")["recurringEventId"],
        "series"
    );
    assert_eq!(fixture.google.event("series_2")["summary"], "Second");

    fixture.delete(&fixture.imported("Second").id);
    fixture.sync();
    assert_eq!(fixture.google.only_event()["id"], "series_1");
    fixture.assert_settled();
}

#[test]
fn an_untitled_event_is_edited_without_gaining_a_title() {
    let fixture = Fixture::new();
    fixture.google.seed(json!({"id": "missing"}));
    fixture.google.seed(json!({"id": "empty", "summary": ""}));
    fixture
        .google
        .seed(json!({"id": "literal", "summary": "(No title)"}));
    fixture.sync();
    assert_eq!(
        fixture.count("SELECT count(*) FROM events WHERE title = ''"),
        2
    );

    for (id, summary) in [("missing", ""), ("empty", ""), ("literal", "(No title)")] {
        let event = fixture.linked(id);
        assert_eq!(event.content.title, summary, "{id}");
        let mut moved = input(None, &event.content.title, 13);
        fixture.update(&event.id, moved.clone());
        fixture.sync();
        moved.description = Some("Notes".to_owned());
        fixture.update(&event.id, moved);
        fixture.sync();

        let remote = fixture.google.event(id);
        assert_eq!(remote["summary"].as_str().unwrap_or_default(), summary);
        assert_eq!(remote["start"]["dateTime"], "2026-12-14T13:00:00.000Z");
        assert_eq!(remote["description"], "Notes");
    }
    fixture.assert_settled();

    let event = fixture.linked("missing");
    fixture.update(&event.id, input(None, "Named", 13));
    fixture.sync();
    assert_eq!(fixture.google.event("missing")["summary"], "Named");
    fixture.update(&event.id, input(None, "", 13));
    fixture.sync();
    assert_eq!(fixture.google.event("missing")["summary"], "");
    assert_eq!(fixture.linked("missing").content.title, "");
}
