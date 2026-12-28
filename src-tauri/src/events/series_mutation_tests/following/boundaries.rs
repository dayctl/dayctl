use super::*;

#[test]
fn following_keeps_until_and_weekday_alignment() {
    let mut connection = memory();
    let recurrence = json!({
        "frequency": "weekly", "interval": 2, "weekdays": ["monday", "friday"],
        "end": { "kind": "onDate", "date": "2026-05-15" },
    });
    let series = daily(&mut connection, recurrence);
    let before = starts(&window(&connection));

    let outcome = change(
        &mut connection,
        &series,
        "20260410",
        "following",
        same_day("Tail", "2026-04-10", "2026-04-11"),
    )
    .unwrap();

    let created = outcome.created_series_id.unwrap();
    assert_eq!(
        rule(&connection, &series).as_deref(),
        Some("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR;COUNT=3")
    );
    assert!(
        rule(&connection, &created)
            .unwrap()
            .ends_with("UNTIL=20260515")
    );
    assert_eq!(starts(&window(&connection)), before);
}

#[test]
fn following_at_the_first_occurrence_edits_the_series_and_at_the_last_keeps_one_occurrence() {
    let mut connection = memory();
    let first = daily(&mut connection, counted(3));

    let outcome = change(
        &mut connection,
        &first,
        "20260323",
        "following",
        same_day("All", "2026-03-23", "2026-03-24"),
    )
    .unwrap();

    assert_eq!(outcome.created_series_id, None);
    assert_eq!(count(&connection, "event_series"), 1);
    assert!(dated(&connection).iter().all(|item| item.0 == "All"));

    let outcome = change(
        &mut connection,
        &first,
        "20260325",
        "following",
        same_day("Last", "2026-03-25", "2026-03-26"),
    )
    .unwrap();

    let created = outcome.created_series_id.unwrap();
    assert_eq!(
        rule(&connection, &first).as_deref(),
        Some("FREQ=DAILY;COUNT=2")
    );
    assert_eq!(
        rule(&connection, &created).as_deref(),
        Some("FREQ=DAILY;COUNT=1")
    );
}

#[test]
fn a_split_across_a_daylight_saving_change_keeps_the_wall_clock_time() {
    let mut connection = memory();
    let request = series_request(json!({
        "recurrence": { "frequency": "weekly", "interval": 1, "end": { "kind": "never" } },
    }));
    let series = create(&mut connection, &request).unwrap().series_id;
    let before = starts(&query(
        &connection,
        "2026-03-23",
        "2026-05-01",
        "Europe/Prague",
    ));
    let event = json!({
        "title": "Later",
        "allDay": false,
        "startsAt": "2026-04-06T07:00:00.000Z",
        "endsAt": "2026-04-06T07:30:00.000Z",
    });
    let request = update_request(
        &connection,
        &series,
        "20260406T090000",
        "following",
        event,
        json!({ "timeZone": "Europe/Prague" }),
    );

    series_edit_request::update(&mut connection, &request).unwrap();

    assert_eq!(
        starts(&query(
            &connection,
            "2026-03-23",
            "2026-05-01",
            "Europe/Prague"
        )),
        before
    );
    assert_eq!(before[0], "2026-03-23T08:00:00.000Z");
    assert_eq!(before[1], "2026-03-30T07:00:00.000Z");
}
