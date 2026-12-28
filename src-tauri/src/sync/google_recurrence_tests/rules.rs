use super::*;

#[test]
fn imported_instances_show_the_rule_of_their_series() {
    let fixture = Fixture::new();
    series(&fixture);

    let recurrence = instance(&fixture, "14").occurrence.unwrap().recurrence;

    assert_eq!(
        serde_json::to_value(recurrence).unwrap(),
        json!({"frequency": "weekly", "interval": 1, "weekdays": ["monday"],
            "end": {"kind": "afterCount", "count": 4}})
    );
}

#[test]
fn a_rule_the_editor_cannot_show_in_full_is_not_offered_for_editing() {
    let fixture = Fixture::new();
    series(&fixture);
    let mut master = fixture.google.event("weekly");
    master["recurrence"] = json!(["RRULE:FREQ=WEEKLY;BYSETPOS=1;BYDAY=MO"]);
    fixture.google.seed(master);
    fixture.execute("DELETE FROM series_masters");
    fixture.sync();

    let occurrence = instance(&fixture, "14").occurrence.unwrap();
    assert_eq!(occurrence.recurrence, None);
}

#[test]
fn changing_the_rule_of_all_events_patches_the_series() {
    let fixture = Fixture::new();
    series(&fixture);

    change_rule(&fixture, &instance(&fixture, "14"), "series", daily(3));
    assert_eq!(
        days(&fixture),
        ["2026-12-07", "2026-12-08", "2026-12-09"],
        "the new pattern is shown before it reaches Google"
    );
    fixture.sync();

    assert_eq!(
        fixture.google.event("weekly")["recurrence"],
        json!(["RRULE:FREQ=DAILY;COUNT=3"])
    );
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
}

#[test]
fn a_rule_change_that_would_drop_changed_occurrences_writes_nothing() {
    for scope in ["series", "following"] {
        let fixture = Fixture::new();
        series(&fixture);
        exceptions(&fixture);
        let writes = fixture.google.writes();

        change_rule(&fixture, &instance(&fixture, "14"), scope, daily(3));
        fixture.sync();

        assert_eq!(fixture.google.writes(), writes, "{scope}");
        assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
    }
}
