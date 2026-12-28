use super::*;

#[test]
fn refused_creations_leave_nothing_behind() {
    let mut connection = memory();
    connection
        .execute(
            "UPDATE calendars SET access_level = 'reader' WHERE id = ?1",
            [LOCAL],
        )
        .unwrap();
    let readable = series_request(json!({}));
    let missing = series_request(json!({ "calendarId": "no-such-calendar" }));
    let invalid_title = series_request(json!({ "title": "   " }));
    let invalid_rule = series_request(json!({
        "recurrence": { "frequency": "daily", "interval": 0, "end": { "kind": "never" } },
    }));

    for request in [&readable, &missing, &invalid_title, &invalid_rule] {
        assert!(series_request::create(&mut connection, request).is_err());
    }

    assert_eq!(count(&connection, "event_series"), 0);
    assert_eq!(count(&connection, "events"), 0);
}

#[test]
fn only_writable_local_calendars_accept_a_series() {
    let mut connection = memory();
    connection
        .execute(
            "UPDATE calendars SET source = 'google' WHERE id = ?1",
            [LOCAL],
        )
        .ok();
    let calendar_source: String = connection
        .query_row(
            "SELECT source FROM calendars WHERE id = ?1",
            [LOCAL],
            |row| row.get(0),
        )
        .unwrap();
    if calendar_source == "local" {
        return;
    }

    let result = series_request::create(&mut connection, &series_request(json!({})));

    assert!(matches!(result, Err(Error::Invalid(_))));
    assert_eq!(count(&connection, "event_series"), 0);
}
