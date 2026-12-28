use super::*;

#[test]
fn a_split_rule_that_cannot_be_proven_equivalent_is_refused_and_writes_nothing() {
    let mut connection = memory();
    let schedule = Schedule::AllDay {
        start: chrono::NaiveDate::from_ymd_opt(2026, 3, 31).unwrap(),
        days: 1,
    };
    let series = "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e";
    save(
        &connection,
        LOCAL,
        series,
        &SeriesInput {
            details: Details {
                title: "Last weekday".to_owned(),
                location: None,
                description: None,
            },
            schedule,
            recurrence: Recurrence {
                rule: Some("FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1".to_owned()),
                rdates: Vec::new(),
                exdates: Vec::new(),
            },
        },
    )
    .unwrap();
    let before = snapshot(&connection, series);

    assert_eq!(
        kind(split_at(&mut connection, series, "20260529")),
        MutationKind::Unsupported
    );
    assert_eq!(snapshot(&connection, series), before);
}

#[test]
fn counted_splits_cannot_leave_an_empty_or_negative_tail() {
    let mut connection = memory();
    let series = daily(&mut connection, counted(3));
    let outcome = split_at(&mut connection, &series, "20260325").unwrap();
    let created = outcome.created_series_id.unwrap();

    assert_eq!(
        rule(&connection, &series).as_deref(),
        Some("FREQ=DAILY;COUNT=2")
    );
    assert_eq!(
        rule(&connection, &created).as_deref(),
        Some("FREQ=DAILY;COUNT=1")
    );
    assert_eq!(
        kind(split_at(&mut connection, &series, "20260325")),
        MutationKind::Stale
    );
}
