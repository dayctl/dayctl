use super::*;

#[test]
fn a_series_change_cannot_move_to_another_day() {
    let fixture = Fixture::new();
    series(&fixture);
    let mut instance = fixture.linked("weekly_20261214");
    instance.content.starts_at = "2026-12-15T09:00:00.000Z".into();
    let occurrence = instance.occurrence.as_ref().unwrap();
    let request = serde_json::from_value(json!({
        "seriesId": occurrence.series_id, "originalStart": occurrence.original_start,
        "expectedRevision": occurrence.revision, "scope": "series", "timeZone": "UTC",
        "event": {"title": "Standup", "location": null, "description": null, "allDay": false,
            "startsAt": "2026-12-15T09:00:00.000Z", "endsAt": "2026-12-15T10:00:00.000Z"},
        "recurrence": null, "discardConfirmation": null,
    }))
    .unwrap();

    let refused = fixture
        .database
        .with(|connection| series_edit_request::update(connection, &request));

    assert!(refused.is_err());
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
}

#[test]
fn a_later_start_time_keeps_the_last_occurrence_of_a_series_with_an_end_date() {
    for scope in ["series", "following"] {
        let fixture = Fixture::new();
        series(&fixture);
        let mut master = fixture.google.event("weekly");
        master["recurrence"] = json!(["RRULE:FREQ=WEEKLY;UNTIL=20261228T090000Z"]);
        fixture.google.seed(master);
        let instance = fixture.linked("weekly_20261214");

        edit(&fixture, &instance, scope, "Standup", 11);
        if scope == "following" {
            assert_following_blocked(&fixture);
            continue;
        }
        fixture.sync();

        let changed = fixture.google.event("weekly");
        assert_eq!(
            changed["recurrence"],
            json!(["RRULE:FREQ=WEEKLY;UNTIL=20261228T110000Z"]),
            "{scope}"
        );
    }
}

#[test]
fn a_new_time_for_all_events_is_refused_when_single_events_were_changed() {
    let fixture = Fixture::new();
    series(&fixture);
    exceptions(&fixture);
    let writes = fixture.google.writes();
    let instance = fixture.linked("weekly_20261214");

    edit(&fixture, &instance, "series", "Standup", 11);
    fixture.sync();

    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
}

#[test]
fn a_weekly_instance_moves_to_the_afternoon_twice_and_refuses_a_stale_revision() {
    let fixture = Fixture::new();
    series(&fixture);
    let before = fixture.linked("weekly_20261214");

    edit(&fixture, &before, "occurrence", "Standup", 16);
    edit(&fixture, &before, "occurrence", "Standup", 17);
    fixture.sync();
    assert_eq!(
        fixture.google.event("weekly_20261214")["start"]["dateTime"],
        "2026-12-14T17:00:00.000Z"
    );
    assert_eq!(
        fixture.google.event("weekly_20261221")["start"]["dateTime"],
        "2026-12-21T09:00:00Z"
    );

    let occurrence = before.occurrence.as_ref().unwrap();
    let stale = serde_json::from_value(json!({
        "seriesId": occurrence.series_id, "originalStart": occurrence.original_start,
        "expectedRevision": occurrence.revision, "scope": "occurrence", "timeZone": "UTC",
        "event": {"title": "Standup", "allDay": false,
            "startsAt": "2026-12-14T16:00:00.000Z", "endsAt": "2026-12-14T17:00:00.000Z"},
    }))
    .unwrap();
    let refused = fixture
        .database
        .with(|connection| series_edit_request::update(connection, &stale))
        .unwrap_err();
    assert!(format!("{refused:?}").contains("Stale"), "{refused:?}");
}
