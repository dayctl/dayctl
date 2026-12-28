use super::*;

#[test]
fn provider_expanded_instances_are_never_expanded_again() {
    let mut connection = database();
    let instance = add(
        &mut connection,
        false,
        "2025-01-10T09:00:00.000Z",
        "2025-01-10T10:00:00.000Z",
    );
    connection
        .execute(
            r#"UPDATE events SET recurrence = '["RRULE:FREQ=DAILY"]' WHERE id = ?1"#,
            [&instance],
        )
        .unwrap();
    let result = query(&connection, "2025-01-01", "2025-02-01", "UTC");
    assert_eq!(ids(&result), [instance.as_str()]);
    assert!(result.items[0].occurrence.is_none());
}

fn daily_series(connection: &mut Connection) -> String {
    series::create(
        connection,
        LOCAL,
        SeriesInput {
            details: Details {
                title: "Series".to_owned(),
                location: None,
                description: None,
            },
            schedule: Schedule::Timed {
                start: chrono::NaiveDate::from_ymd_opt(2025, 1, 1)
                    .unwrap()
                    .and_hms_opt(9, 0, 0)
                    .unwrap(),
                zone: Zone::Utc,
                seconds: 3_600,
            },
            recurrence: Recurrence {
                rule: Some("FREQ=DAILY".to_owned()),
                ..Default::default()
            },
        },
    )
    .unwrap()
    .id
}

#[test]
fn occurrences_keep_their_identity_across_overlapping_windows() {
    let mut connection = database();
    let series_id = daily_series(&mut connection);
    let first = query(&connection, "2025-01-05", "2025-01-12", "UTC");
    let second = query(&connection, "2025-01-08", "2025-01-15", "Europe/Prague");
    let identities = |result: &RangeResult| {
        result
            .items
            .iter()
            .map(|item| item.occurrence.as_ref().unwrap().id.clone())
            .collect::<Vec<_>>()
    };
    let shared: Vec<_> = identities(&first)
        .into_iter()
        .filter(|id| identities(&second).contains(id))
        .collect();
    assert_eq!(shared.len(), 4);
    assert_eq!(shared[0], format!("{series_id}/20250108T090000"));
    assert_eq!(identities(&first), {
        let mut sorted = identities(&first);
        sorted.sort();
        sorted
    });
}

#[test]
fn the_ipc_response_has_a_stable_camel_case_shape() {
    let mut connection = database();
    let plain = add(
        &mut connection,
        false,
        "2025-01-02T09:00:00.000Z",
        "2025-01-02T10:00:00.000Z",
    );
    let series_id = daily_series(&mut connection);
    let broken = daily_series(&mut connection);
    connection
        .execute(
            "UPDATE event_series SET rule = 'FREQ=HOURLY' WHERE id = ?1",
            [&broken],
        )
        .unwrap();
    let value: Value =
        serde_json::to_value(query(&connection, "2025-01-02", "2025-01-03", "UTC")).unwrap();
    let items = value["items"].as_array().unwrap();
    assert_eq!(items.len(), 2);
    let find = |id: &str| items.iter().find(|item| item["event"]["id"] == id).unwrap();
    assert!(find(&plain).get("occurrence").is_none());
    assert_eq!(
        find(&series_id)["occurrence"],
        json!({
            "id": format!("{series_id}/20250102T090000"),
            "seriesId": series_id,
            "originalStart": "20250102T090000",
            "revision": "1",
            "modified": false,
            "recurrence": { "frequency": "daily", "interval": 1, "end": { "kind": "never" } }
        })
    );
    assert_eq!(value["failed"][0]["seriesId"], broken);
    assert_eq!(value["failed"][0]["error"]["kind"], "unsupported");
}

#[test]
fn expansion_needs_no_connection_and_matches_the_combined_query() {
    let mut connection = database();
    daily_series(&mut connection);
    add(
        &mut connection,
        false,
        "2025-01-02T12:00:00.000Z",
        "2025-01-02T13:00:00.000Z",
    );
    let limits = Limits::default();
    let window = request("2025-01-01", "2025-01-08", "UTC")
        .window(&limits)
        .unwrap();
    let snapshot = range::snapshot(&connection, &window).unwrap();
    drop(connection);
    let result = range::resolve(snapshot, &window, &limits).unwrap();
    assert_eq!(result.items.len(), 8);
}

#[test]
fn too_many_occurrences_are_an_explicit_range_error() {
    let mut connection = database();
    for _ in 0..6 {
        daily_series(&mut connection);
    }
    let limits = Limits {
        max_occurrences: 100,
        ..Default::default()
    };
    let window = request("2025-01-01", "2025-03-01", "UTC")
        .window(&limits)
        .unwrap();
    let result = range::list(&connection, &window, &limits);
    assert!(matches!(result, Err(Error::InvalidRange(_))));
}
