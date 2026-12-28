use super::*;

#[test]
fn a_series_is_imported_as_editable_occurrences() {
    let fixture = imported(Vec::new());

    assert_eq!(fixture.titles(), ["Weekly", "Weekly", "Weekly"]);
    assert_eq!(fixture.count("series_masters"), 1);
}

#[test]
fn queued_changes_to_two_occurrences_follow_each_other_without_a_conflict() {
    let first = with_override("Moved");
    let second = first.replace(WEEKLY, &format!("{WEEKLY}EXDATE:20261224T090000Z\r\n"));
    let fixture = imported(vec![
        resource("\"1\"", &ics("one", "Weekly", WEEKLY)),
        Reply::status("204 No Content"),
        resource("\"2\"", &first),
        resource("\"2\"", &first),
        Reply::status("204 No Content"),
        resource("\"3\"", &second),
        token("t1"),
    ]);
    let ids = fixture.occurrences();

    fixture.rename(&ids[0], "Moved").unwrap();
    fixture
        .database
        .with(|connection| crate::events::repository::delete(connection, &ids[1]))
        .unwrap();
    fixture.sync().unwrap();

    assert_eq!(fixture.count("sync_conflicts"), 0);
    assert_eq!(fixture.count("sync_outbox"), 0);
    let puts = fixture.sent("PUT ");
    assert_eq!(puts[0].0.as_deref(), Some("\"1\""));
    assert!(puts[0].1.contains("RECURRENCE-ID:20261217T090000Z\r\n"));
    assert_eq!(puts[1].0.as_deref(), Some("\"2\""));
    assert!(puts[1].1.contains("EXDATE:20261224T090000Z\r\n"));
    assert!(puts[1].1.contains("SUMMARY:Moved\r\n"));
}

#[test]
fn a_whole_series_is_renamed_in_its_resource() {
    let fixture = imported(vec![
        resource("\"1\"", &ics("one", "Weekly", WEEKLY)),
        Reply::status("204 No Content"),
        resource("\"2\"", &ics("one", "Team", WEEKLY)),
        token("t1"),
    ]);
    let mut request = fixture.whole_series(&fixture.occurrences()[0]);
    request["timeZone"] = json!("UTC");
    request["event"] = json!({
        "title": "Team",
        "allDay": false,
        "startsAt": "2026-12-17T09:00:00.000Z",
        "endsAt": "2026-12-17T10:00:00.000Z",
    });

    fixture
        .database
        .with(|connection| {
            let request = serde_json::from_value(request).unwrap();
            crate::events::series_edit_request::update(connection, &request)
        })
        .unwrap();
    fixture.sync().unwrap();

    assert_eq!(fixture.count("sync_outbox"), 0);
    let puts = fixture.sent("PUT ");
    assert!(puts[0].1.contains("SUMMARY:Team\r\n") && puts[0].1.contains(WEEKLY));
}

#[test]
fn a_whole_series_is_deleted_conditionally() {
    let fixture = imported(vec![Reply::status("204 No Content"), token("t1")]);
    let request = fixture.whole_series(&fixture.occurrences()[0]);

    fixture
        .database
        .with(|connection| {
            let request = serde_json::from_value(request).unwrap();
            crate::events::series_edit_request::delete(connection, &request)
        })
        .unwrap();
    fixture.sync().unwrap();

    assert_eq!(fixture.count("sync_outbox"), 0);
    assert_eq!(fixture.sent("DELETE ")[0].0.as_deref(), Some("\"1\""));
}

#[test]
fn a_new_series_is_created_with_its_rule_and_time_zone() {
    let fixture = fixture({
        let [listed, _] = inventory(&[]);
        let mut replies = vec![token("t1"), listed];
        replies.extend([
            Reply::status("201 Created"),
            resource("\"1\"", &ics("one", "Weekly", WEEKLY)),
            token("t1"),
        ]);
        replies
    });
    fixture.sync().unwrap();
    let request = json!({
        "calendarId": fixture.calendar_id,
        "title": "Standup",
        "allDay": false,
        "startsAt": "2026-12-17T08:00:00.000Z",
        "endsAt": "2026-12-17T09:00:00.000Z",
        "timeZone": "Europe/Prague",
        "recurrence": { "frequency": "daily", "interval": 1, "end": { "kind": "afterCount", "count": 3 } },
    });

    fixture
        .database
        .with(|connection| {
            let request = serde_json::from_value(request).unwrap();
            crate::events::series_request::create(connection, &request)
        })
        .unwrap();
    fixture.sync().unwrap();

    assert_eq!(fixture.count("sync_outbox"), 0);
    let sent = &fixture.sent("PUT ")[0].1;
    for line in [
        "BEGIN:VTIMEZONE\r\n",
        "DTSTART;TZID=\"Europe/Prague\":20261217T090000\r\n",
        "RRULE:FREQ=DAILY;COUNT=3\r\n",
    ] {
        assert!(sent.contains(line), "{line}");
    }
}

#[test]
fn a_series_beyond_the_imported_window_is_still_confirmed() {
    let distant = ics("one", "Later", WEEKLY).replace("20261217", "20311217");
    let [listed, _] = inventory(&[]);
    let fixture = fixture(vec![
        token("t1"),
        listed,
        Reply::status("201 Created"),
        resource("\"1\"", &distant),
        token("t1"),
    ]);
    fixture.sync().unwrap();
    let request = json!({
        "calendarId": fixture.calendar_id,
        "title": "Later",
        "allDay": false,
        "startsAt": "2031-12-17T09:00:00.000Z",
        "endsAt": "2031-12-17T10:00:00.000Z",
        "timeZone": "UTC",
        "recurrence": { "frequency": "weekly", "interval": 1, "end": { "kind": "afterCount", "count": 3 } },
    });

    fixture
        .database
        .with(|connection| {
            let request = serde_json::from_value(request).unwrap();
            crate::events::series_request::create(connection, &request)
        })
        .unwrap();
    fixture.sync().unwrap();

    assert_eq!(fixture.count("sync_outbox"), 0);
}
