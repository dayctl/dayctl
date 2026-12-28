use super::*;

pub(super) fn recurring_events(session: &Session) {
    let request = json!({
        "calendarId": session.calendar_id, "title": "Daily", "allDay": false,
        "startsAt": "2026-12-17T08:00:00.000Z", "endsAt": "2026-12-17T09:00:00.000Z",
        "timeZone": "Europe/Prague",
        "recurrence": { "frequency": "daily", "interval": 1, "end": { "kind": "afterCount", "count": 3 } },
    });
    session
        .database
        .with(|connection| {
            let request = serde_json::from_value(request).unwrap();
            crate::events::series_request::create(connection, &request)
        })
        .unwrap();
    session.sync("create series");
    session.sync("after series");
    session.settled("create series");
    assert_eq!(session.titles(), ["Daily", "Daily", "Daily"]);

    let occurrences = session.ids();
    session
        .database
        .with(|connection| {
            let mut changed = input(&session.calendar_id, "Moved", 13);
            changed.starts_at = "2026-12-18T13:00:00.000Z".to_owned();
            changed.ends_at = "2026-12-18T14:00:00.000Z".to_owned();
            crate::events::repository::update(connection, &occurrences[1], changed)?;
            crate::events::repository::delete(connection, &occurrences[2])
        })
        .unwrap();
    session.sync("occurrences");
    session.sync("after occurrences");
    session.settled("occurrences");
    assert_eq!(session.titles(), ["Daily", "Moved"]);
}

pub(super) fn series_edits(session: &Session) {
    let id = session.ids().remove(0);
    let revision = session.rows("SELECT etag FROM external_event_links l JOIN events e ON e.id = l.event_id WHERE e.deleted_at IS NULL ORDER BY e.starts_at").remove(0);
    session
        .database
        .with(|connection| {
            let request = serde_json::from_value(json!({
                "seriesId": id, "originalStart": "2026-12-17T08:00:00.000Z",
                "expectedRevision": revision, "scope": "series", "timeZone": "Europe/Prague",
                "event": { "title": "Standup", "allDay": false,
                  "startsAt": "2026-12-17T10:00:00.000Z", "endsAt": "2026-12-17T11:00:00.000Z" },
            }))
            .unwrap();
            crate::events::series_edit_request::update(connection, &request)
        })
        .unwrap();
    session.sync("edit series");
    session.sync("after edit series");
    session.settled("edit series");
    assert_eq!(session.titles(), ["Standup", "Moved"]);

    let id = session.ids().remove(0);
    let revision = session.rows("SELECT etag FROM external_event_links l JOIN events e ON e.id = l.event_id WHERE e.deleted_at IS NULL ORDER BY e.starts_at").remove(0);
    session
        .database
        .with(|connection| {
            let request = serde_json::from_value(json!({
                "seriesId": id, "originalStart": "2026-12-17T10:00:00.000Z",
                "expectedRevision": revision, "scope": "series",
            }))
            .unwrap();
            crate::events::series_edit_request::delete(connection, &request)
        })
        .unwrap();
    session.sync("delete series");
    session.sync("after delete series");
    session.settled("delete series");
    assert!(session.titles().is_empty());
}

pub(super) fn conversions(session: &Session) {
    let repeat = |title: &str| {
        json!({
            "calendarId": session.calendar_id, "title": title, "allDay": false,
            "startsAt": "2026-12-17T09:00:00.000Z", "endsAt": "2026-12-17T10:00:00.000Z",
            "timeZone": "Europe/Prague",
            "recurrence": { "frequency": "weekly", "interval": 1, "end": { "kind": "afterCount", "count": 2 } },
        })
    };
    let id = session.ids().remove(0);
    session
        .database
        .with(|connection| {
            let request = serde_json::from_value(repeat("Local")).unwrap();
            crate::events::series_request::repeat(connection, &id, &request)
        })
        .unwrap();
    session.sync("convert to series");
    session.sync("after convert");
    session.settled("convert");
    assert_eq!(session.titles(), ["Local", "Local"]);

    let series = session
        .database
        .with(|connection| {
            let request = serde_json::from_value(repeat("Unsent")).unwrap();
            crate::events::series_request::create(connection, &request)
        })
        .unwrap();
    session
        .database
        .with(|connection| {
            let request = serde_json::from_value(json!({
                "seriesId": series.series_id, "originalStart": "20261224T100000",
                "expectedRevision": "", "scope": "occurrence", "timeZone": "Europe/Prague",
                "event": { "title": "Early", "allDay": false,
                  "startsAt": "2026-12-24T07:00:00.000Z", "endsAt": "2026-12-24T08:00:00.000Z" },
            }))
            .unwrap();
            crate::events::series_edit_request::update(connection, &request)
        })
        .unwrap();
    session.sync("unsent series");
    session.sync("after unsent series");
    session.settled("unsent series");
    assert_eq!(session.titles(), ["Local", "Unsent", "Early", "Local"]);
}
