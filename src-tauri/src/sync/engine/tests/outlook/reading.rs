use super::*;

#[test]
fn an_account_follows_graph_through_pages_deltas_series_and_expired_cursors() {
    let deltas = Mutex::new(0);
    let fixture = fixture(
        Box::new(move |_, path, _, token| {
            if token == "stale" {
                return (
                    401,
                    json!({ "error": { "code": "InvalidAuthenticationToken" } }),
                );
            }
            match path {
                "me/calendars" => calendars(),
                path if path.starts_with("me/calendars/shared/") => empty("BASE/delta-shared"),
                "delta-shared" => empty("BASE/delta-shared"),
                path if path
                    .starts_with("me/calendars/remote-calendar/calendarView/delta?start") =>
                {
                    let mut deltas = deltas.lock().unwrap();
                    *deltas += 1;
                    if *deltas > 1 {
                        return (
                            200,
                            json!({ "value": [plain("a", "After reset", "a3")],
                                "@odata.deltaLink": "BASE/delta-3" }),
                        );
                    }
                    (
                        200,
                        json!({ "value": [plain("a", "Alpha", "a1"), plain("gone", "Gone", "g1"), slim("o1", 1)],
                            "@odata.nextLink": "BASE/page-2" }),
                    )
                }
                "page-2" => {
                    let mut exception = master("Moved");
                    exception["id"] = "o2".into();
                    exception["type"] = "exception".into();
                    exception["seriesMasterId"] = "series".into();
                    exception["originalStart"] = format!("{}Z", at(2, 12)).into();
                    (
                        200,
                        json!({ "value": [exception, slim("o3", 3)], "@odata.deltaLink": "BASE/delta-1" }),
                    )
                }
                "me/calendars/remote-calendar/events/series" => (200, master("Standup")),
                "delta-1" => (
                    200,
                    json!({ "value": [
                        { "id": "gone", "@removed": { "reason": "deleted" } },
                        { "id": "elsewhere", "@removed": { "reason": "deleted" } },
                        plain("a", "Alpha 2", "a2"),
                        master("Renamed"),
                    ], "@odata.deltaLink": "BASE/delta-2" }),
                ),
                path if path
                    .starts_with("me/calendars/remote-calendar/events/series/instances?") =>
                {
                    (200, json!({ "value": [slim("o1", 1), slim("o4", 4)] }))
                }
                "delta-2" => (410, json!({ "error": { "code": "SyncStateNotFound" } })),
                _ => (404, json!({ "error": { "code": "ErrorItemNotFound" } })),
            }
        }),
        false,
    );

    let report = fixture
        .engine
        .sync_account_with_credential(&fixture.account, "stale")
        .unwrap();
    assert_eq!(report.outcome, SyncOutcome::Successful, "{report:?}");
    assert_eq!(
        fixture.titles(),
        ["Alpha", "Gone", "Moved", "Standup", "Standup"]
    );
    let (access, payload, series): (String, String, String) = fixture
        .database
        .with(|connection| {
            Ok((
                connection.query_row(
                    "SELECT group_concat(access_level, ' ') FROM (SELECT access_level FROM calendars WHERE source = 'outlook' ORDER BY provider_calendar_id)",
                    [],
                    |row| row.get(0),
                )?,
                connection.query_row(
                    "SELECT provider_payload FROM external_event_links WHERE provider_event_id = 'o1'",
                    [],
                    |row| row.get(0),
                )?,
                connection.query_row("SELECT payload FROM series_masters", [], |row| row.get(0))?,
            ))
        })
        .unwrap();
    assert_eq!(access, "reader reader");
    let payload: Value = serde_json::from_str(&payload).unwrap();
    assert_eq!(payload["organizer"]["email"], "ada@example.test");
    assert_eq!(payload["selfResponse"], "tentative");
    assert_eq!(payload["hangoutLink"], "https://teams.example.test/join");
    assert_eq!(payload["locked"], true);
    let series: Value = serde_json::from_str(&series).unwrap();
    assert_eq!(series["recurrence"][0], "RRULE:FREQ=DAILY");
    assert_eq!(series["start"]["timeZone"], "Europe/Berlin");

    fixture.sync().unwrap();
    assert_eq!(fixture.titles(), ["Alpha 2", "Renamed", "Renamed"]);

    fixture.sync().unwrap();
    assert_eq!(fixture.titles(), ["After reset"]);
}

#[test]
fn throttling_is_respected_and_links_to_other_hosts_are_refused() {
    let first = Mutex::new(true);
    let fixture = fixture(
        Box::new(move |_, path, _, _| match path {
            "me/calendars" => calendars(),
            path if path.contains("/shared/") => empty("BASE/delta-shared"),
            path if path.contains("calendarView/delta?start") => {
                if std::mem::take(&mut *first.lock().unwrap()) {
                    return (429, json!({ "error": { "code": "TooManyRequests" } }));
                }
                (
                    200,
                    json!({ "value": [plain("a", "Alpha", "a1")],
                        "@odata.nextLink": "https://elsewhere.example.test/v1.0/steal" }),
                )
            }
            _ => empty("BASE/delta-shared"),
        }),
        false,
    );
    let _ = fixture.sync();
    let delay: Option<String> = fixture
        .database
        .with(|connection| {
            Ok(connection.query_row(
                "SELECT retry_after FROM calendar_sync_state WHERE calendar_id = ?1",
                [&fixture.calendar],
                |row| row.get(0),
            )?)
        })
        .unwrap();
    assert!(delay.is_some());

    let _ = fixture.sync();
    assert!(fixture.titles().is_empty());
}
