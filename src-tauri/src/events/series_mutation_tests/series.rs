use super::*;

#[test]
fn a_series_edit_shifts_the_schedule_and_keeps_valid_exceptions() {
    let mut connection = memory();
    let request = series_request(json!({
        "recurrence": { "frequency": "weekly", "interval": 1, "end": { "kind": "never" } },
    }));
    let series = create(&mut connection, &request).unwrap().series_id;
    remove(&mut connection, &series, "20260330T090000", "occurrence").unwrap();
    let event = json!({
        "title": "Planning",
        "allDay": false,
        "startsAt": "2026-04-06T08:30:00.000Z",
        "endsAt": "2026-04-06T09:00:00.000Z",
    });
    let request = update_request(
        &connection,
        &series,
        "20260406T090000",
        "series",
        event,
        json!({ "timeZone": "Europe/Prague" }),
    );

    series_edit_request::update(&mut connection, &request).unwrap();

    assert_eq!(exceptions(&connection, &series), ["20260330T103000"]);
    let result = query(&connection, "2026-03-23", "2026-04-13", "Europe/Prague");
    assert_eq!(
        starts(&result),
        ["2026-03-23T09:30:00.000Z", "2026-04-06T08:30:00.000Z"]
    );
    assert!(
        result
            .items
            .iter()
            .all(|item| item.event.content.title == "Planning")
    );
}

#[test]
fn a_rule_change_that_would_orphan_exceptions_needs_an_explicit_resolution() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    remove(&mut connection, &series, "20260324", "occurrence").unwrap();
    let every_other = json!({ "frequency": "daily", "interval": 2, "end": { "kind": "never" } });
    let event = day_event("x", "2026-03-23", "2026-03-24");
    let rejected = update_request(
        &connection,
        &series,
        "20260323",
        "series",
        event.clone(),
        json!({ "recurrence": every_other }),
    );

    let confirmation = token(series_edit_request::update(&mut connection, &rejected));
    assert_eq!(exceptions(&connection, &series), ["20260324"]);
    assert_eq!(rule(&connection, &series).as_deref(), Some("FREQ=DAILY"));

    let accepted = update_request(
        &connection,
        &series,
        "20260323",
        "series",
        event,
        json!({ "recurrence": every_other, "discardConfirmation": confirmation }),
    );
    let outcome = series_edit_request::update(&mut connection, &accepted).unwrap();

    assert_eq!(outcome.removed_exceptions, 1);
    assert!(exceptions(&connection, &series).is_empty());
    assert_eq!(
        rule(&connection, &series).as_deref(),
        Some("FREQ=DAILY;INTERVAL=2")
    );
}

#[test]
fn deleting_a_series_removes_its_exceptions_in_the_same_transaction() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    remove(&mut connection, &series, "20260324", "occurrence").unwrap();
    change(
        &mut connection,
        &series,
        "20260325",
        "occurrence",
        day_event("m", "2026-03-26", "2026-03-27"),
    )
    .unwrap();

    let outcome = remove(&mut connection, &series, "20260326", "series").unwrap();

    assert!(outcome.deleted);
    assert_eq!(outcome.removed_exceptions, 2);
    assert_eq!(count(&connection, "event_series"), 0);
    assert_eq!(count(&connection, "event_exceptions"), 0);
}

#[test]
fn the_local_recurrence_lifecycle_survives_a_restart() {
    let directory = TempDatabase::new();
    let database = directory.open();
    let series = database
        .with(|connection| Ok(daily(connection, never())))
        .unwrap();
    database
        .with(|connection| {
            change(
                connection,
                &series,
                "20260325",
                "occurrence",
                day_event("Moved", "2026-03-30", "2026-03-31"),
            )?;
            remove(connection, &series, "20260326", "occurrence")?;
            change(
                connection,
                &series,
                "20260328",
                "following",
                same_day("Tail", "2026-03-28", "2026-03-29"),
            )
        })
        .unwrap();
    drop(database);

    let restarted = directory.open();
    let (titles, series_rows) = restarted
        .with(|connection| Ok((dated(connection), count(connection, "event_series"))))
        .unwrap();

    assert_eq!(series_rows, 2);
    assert_eq!(titles.iter().filter(|item| item.0 == "Moved").count(), 1);
    assert!(
        titles
            .iter()
            .any(|item| item.0 == "Tail" && item.1 == "2026-03-28")
    );
    assert!(
        titles
            .iter()
            .all(|item| item.1 != "2026-03-26" && item.1 != "2026-03-25")
    );
    let remaining = restarted
        .with(|connection| remove(connection, &series, "20260323", "series"))
        .unwrap();
    assert!(remaining.deleted);
}

#[test]
fn a_repeated_identical_request_is_refused_and_never_duplicates_anything() {
    let mut connection = memory();
    let series = daily(&mut connection, counted(5));
    let split = || same_day("Tail", "2026-03-25", "2026-03-26");

    let first = change(&mut connection, &series, "20260325", "following", split()).unwrap();
    let after_split = (dated(&connection), count(&connection, "event_series"));

    assert_eq!(
        kind(change(
            &mut connection,
            &series,
            "20260325",
            "following",
            split()
        )),
        MutationKind::Stale
    );
    assert_eq!(
        kind(remove(&mut connection, &series, "20260325", "following")),
        MutationKind::Stale
    );
    assert_eq!(
        (dated(&connection), count(&connection, "event_series")),
        after_split
    );
    assert_eq!(count(&connection, "event_series"), 2);
    assert!(first.created_series_id.is_some());

    remove(&mut connection, &series, "20260323", "occurrence").unwrap();
    assert_eq!(
        kind(remove(&mut connection, &series, "20260323", "occurrence")),
        MutationKind::Stale
    );
}
