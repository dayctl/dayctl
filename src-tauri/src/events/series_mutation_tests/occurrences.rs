mod refusals;

use super::*;

#[test]
fn one_occurrence_moves_changes_again_and_is_cancelled_without_touching_the_series() {
    let mut connection = memory();
    let series = daily(&mut connection, never());

    change(
        &mut connection,
        &series,
        "20260325",
        "occurrence",
        day_event("Moved", "2026-03-30", "2026-03-31"),
    )
    .unwrap();
    change(
        &mut connection,
        &series,
        "20260325",
        "occurrence",
        day_event("Moved twice", "2026-03-30", "2026-03-31"),
    )
    .unwrap();

    assert_eq!(exceptions(&connection, &series), ["20260325"]);
    let result = window(&connection);
    let moved: Vec<_> = result
        .items
        .iter()
        .filter(|item| item.event.content.title == "Moved twice")
        .collect();
    assert_eq!(moved.len(), 1);
    let occurrence = moved[0].occurrence.as_ref().unwrap();
    assert_eq!(
        (occurrence.id.as_str(), occurrence.modified),
        (format!("{series}/20260325").as_str(), true)
    );
    assert!(!starts(&result).contains(&"2026-03-25".to_owned()));
    assert_eq!(rule(&connection, &series).as_deref(), Some("FREQ=DAILY"));
    assert_eq!(count(&connection, "events"), 0);

    remove(&mut connection, &series, "20260326", "occurrence").unwrap();
    remove(&mut connection, &series, "20260325", "occurrence").unwrap();

    assert_eq!(exceptions(&connection, &series), ["20260325", "20260326"]);
    let titles: Vec<_> = dated(&connection).into_iter().map(|item| item.1).collect();
    assert!(!titles.contains(&"2026-03-26".to_owned()));
    assert_eq!(titles.iter().filter(|day| *day == "2026-03-30").count(), 1);
    assert_eq!(
        kind(remove(&mut connection, &series, "20260326", "occurrence")),
        MutationKind::Stale
    );
}
