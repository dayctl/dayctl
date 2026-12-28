mod discard;

use super::*;

#[test]
fn every_series_and_exception_write_changes_the_revision_and_reads_do_not() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    let created = revision(&connection, &series);
    assert_eq!(revision(&connection, &series), created);

    remove(&mut connection, &series, "20260324", "occurrence").unwrap();
    let cancelled = revision(&connection, &series);
    change(
        &mut connection,
        &series,
        "20260325",
        "occurrence",
        same_day("Moved", "2026-03-26", "2026-03-27"),
    )
    .unwrap();
    let edited = revision(&connection, &series);
    change(
        &mut connection,
        &series,
        "20260325",
        "series",
        same_day("All", "2026-03-25", "2026-03-26"),
    )
    .unwrap();

    let all = [created, cancelled, edited, revision(&connection, &series)];
    assert_eq!(all.iter().collect::<BTreeSet<_>>().len(), 4);
}

#[test]
fn a_stale_revision_is_refused_for_every_scope_and_writes_nothing() {
    let mut connection = memory();
    let series = daily(&mut connection, counted(6));
    let old = revision(&connection, &series);
    remove(&mut connection, &series, "20260325", "occurrence").unwrap();
    let before = snapshot(&connection, &series);

    for scope in ["occurrence", "following", "series"] {
        assert_eq!(
            kind(stale_update(
                &mut connection,
                &series,
                "20260326",
                scope,
                &old
            )),
            MutationKind::Stale,
            "update {scope}"
        );
        assert_eq!(
            kind(stale_delete(
                &mut connection,
                &series,
                "20260326",
                scope,
                &old
            )),
            MutationKind::Stale,
            "delete {scope}"
        );
    }

    assert_eq!(snapshot(&connection, &series), before);
}

#[test]
fn the_second_of_two_concurrent_writers_is_refused() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    let seen_by_both = revision(&connection, &series);

    stale_update(
        &mut connection,
        &series,
        "20260324",
        "occurrence",
        &seen_by_both,
    )
    .unwrap();
    let after_first = snapshot(&connection, &series);

    assert_eq!(
        kind(stale_update(
            &mut connection,
            &series,
            "20260325",
            "following",
            &seen_by_both
        )),
        MutationKind::Stale
    );
    assert_eq!(snapshot(&connection, &series), after_first);
}

#[test]
fn a_malformed_revision_is_an_invalid_identity() {
    let mut connection = memory();
    let series = daily(&mut connection, never());

    for expected in ["", "abc", "-", "1.5"] {
        assert_eq!(
            kind(stale_update(
                &mut connection,
                &series,
                "20260324",
                "occurrence",
                expected
            )),
            MutationKind::InvalidOccurrence
        );
    }
}

#[test]
fn the_outcome_carries_the_new_revision_and_position_for_the_next_save() {
    let mut connection = memory();
    let series = daily(&mut connection, never());

    let first = change(
        &mut connection,
        &series,
        "20260325",
        "series",
        same_day("Later", "2026-03-26", "2026-03-27"),
    )
    .unwrap();
    assert_eq!(first.revision, revision(&connection, &series));
    assert_eq!(first.original_start, "20260326");

    let next = stale_update(
        &mut connection,
        &series,
        &first.original_start,
        "occurrence",
        &first.revision,
    )
    .unwrap();
    assert_eq!(next.original_start, "20260326");
    assert_eq!(next.revision, revision(&connection, &series));

    let split = stale_update(
        &mut connection,
        &series,
        "20260328",
        "following",
        &next.revision,
    )
    .unwrap();
    let created = split.created_series_id.clone().unwrap();
    assert_eq!(split.series_id, created);
    assert_eq!(split.revision, revision(&connection, &created));
    assert_eq!(split.original_start, "20260324");
}
