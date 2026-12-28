mod boundaries;

use super::*;

#[test]
fn following_a_counted_series_splits_the_remaining_count_and_moves_future_exceptions() {
    let mut connection = memory();
    let series = daily(&mut connection, counted(5));
    change(
        &mut connection,
        &series,
        "20260324",
        "occurrence",
        day_event("Early", "2026-03-24", "2026-03-25"),
    )
    .unwrap();
    remove(&mut connection, &series, "20260326", "occurrence").unwrap();

    let outcome = change(
        &mut connection,
        &series,
        "20260325",
        "following",
        same_day("Tail", "2026-03-25", "2026-03-26"),
    )
    .unwrap();

    let created = outcome.created_series_id.unwrap();
    assert_eq!(outcome.series_id, created);
    assert_eq!(
        rule(&connection, &series).as_deref(),
        Some("FREQ=DAILY;COUNT=2")
    );
    assert_eq!(
        rule(&connection, &created).as_deref(),
        Some("FREQ=DAILY;COUNT=3")
    );
    assert_eq!(exceptions(&connection, &series), ["20260324"]);
    assert_eq!(exceptions(&connection, &created), ["20260326"]);
    assert_eq!(
        dated(&connection),
        [
            ("Standup".to_owned(), "2026-03-23".to_owned()),
            ("Early".to_owned(), "2026-03-24".to_owned()),
            ("Tail".to_owned(), "2026-03-25".to_owned()),
            ("Tail".to_owned(), "2026-03-27".to_owned()),
        ]
    );
}

#[test]
fn following_an_endless_series_keeps_every_occurrence_exactly_once() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    let before = starts(&window(&connection));

    let outcome = change(
        &mut connection,
        &series,
        "20260326",
        "following",
        same_day("Tail", "2026-03-26", "2026-03-27"),
    )
    .unwrap();

    let created = outcome.created_series_id.unwrap();
    assert_eq!(
        rule(&connection, &series).as_deref(),
        Some("FREQ=DAILY;COUNT=3")
    );
    assert_eq!(rule(&connection, &created).as_deref(), Some("FREQ=DAILY"));
    assert_eq!(starts(&window(&connection)), before);
    assert_eq!(
        kind(change(
            &mut connection,
            &series,
            "20260326",
            "following",
            same_day("Again", "2026-03-26", "2026-03-27")
        )),
        MutationKind::Stale
    );
    assert_eq!(count(&connection, "event_series"), 2);
}

#[test]
fn a_following_edit_may_change_the_rule_but_must_not_orphan_exceptions_silently() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    remove(&mut connection, &series, "20260327", "occurrence").unwrap();
    let every_other = json!({ "frequency": "daily", "interval": 2, "end": { "kind": "never" } });
    let request = update_request(
        &connection,
        &series,
        "20260326",
        "following",
        same_day("Tail", "2026-03-26", "2026-03-27"),
        json!({ "recurrence": every_other }),
    );

    assert_eq!(
        kind(series_edit_request::update(&mut connection, &request)),
        MutationKind::Orphaned
    );
    assert_eq!(count(&connection, "event_series"), 1);
    assert_eq!(rule(&connection, &series).as_deref(), Some("FREQ=DAILY"));
}

#[test]
fn deleting_following_truncates_the_series_and_removes_only_future_exceptions() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    remove(&mut connection, &series, "20260324", "occurrence").unwrap();
    remove(&mut connection, &series, "20260328", "occurrence").unwrap();

    let outcome = remove(&mut connection, &series, "20260326", "following").unwrap();

    assert_eq!(outcome.removed_exceptions, 1);
    assert_eq!(exceptions(&connection, &series), ["20260324"]);
    assert_eq!(starts(&window(&connection)), ["2026-03-23", "2026-03-25"]);
    assert!(
        remove(&mut connection, &series, "20260323", "following")
            .unwrap()
            .deleted
    );
    assert_eq!(count(&connection, "event_series"), 0);
}

#[test]
fn a_failed_split_changes_nothing() {
    let mut connection = memory();
    let series = daily(&mut connection, never());

    let result = change(
        &mut connection,
        &series,
        "20260326",
        "following",
        same_day("  ", "2026-03-26", "2026-03-27"),
    );

    assert!(matches!(result, Err(Error::Invalid(_))));
    assert_eq!(count(&connection, "event_series"), 1);
    assert_eq!(rule(&connection, &series).as_deref(), Some("FREQ=DAILY"));
}
