use super::*;

#[test]
fn following_changes_remain_pending_without_creating_a_replacement() {
    let fixture = Fixture::new();
    series(&fixture);
    let instance = fixture.linked("weekly_20261221");
    edit(&fixture, &instance, "following", "Planning", 9);

    assert_following_blocked(&fixture);
}

#[test]
fn following_changes_with_extra_dates_are_refused_before_any_write() {
    let fixture = Fixture::new();
    series(&fixture);
    let rules = json!(["RRULE:FREQ=WEEKLY;COUNT=4", "RDATE:20261230T090000Z"]);
    let mut master = fixture.google.event("weekly");
    master["recurrence"] = rules.clone();
    fixture.google.seed(master);
    let writes = fixture.google.writes();

    edit(
        &fixture,
        &fixture.linked("weekly_20261214"),
        "following",
        "Planning",
        11,
    );
    fixture.sync();

    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(fixture.google.event("weekly")["recurrence"], rules);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
    let kept = fixture.database.with(|connection| {
        let (id, revision): (String, String) =
            connection.query_row("SELECT id, revision FROM sync_conflicts", [], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })?;
        let record = super::super::conflicts::load_for_resolution(connection, &id, &revision)?;
        let choice = super::super::conflicts::ConflictResolution::KeepBoth;
        super::super::conflicts::apply(connection, &record, &revision, choice, None)
    });
    assert!(kept.is_err());
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
}

#[test]
fn following_changes_with_extra_dates_are_preserved() {
    let fixture = Fixture::new();
    series(&fixture);
    let mut master = fixture.google.event("weekly");
    master["recurrence"] = json!([
        "RRULE:FREQ=WEEKLY;UNTIL=20261228T090000Z",
        "RDATE:20261209T090000Z,20261223T090000Z",
        "EXDATE:20261207T090000Z,20261228T090000Z"
    ]);
    fixture.google.seed(master);

    edit(
        &fixture,
        &fixture.linked("weekly_20261214"),
        "following",
        "Planning",
        9,
    );
    assert_following_blocked(&fixture);
}

#[test]
fn deleting_following_events_is_preserved_as_a_conflict() {
    let fixture = Fixture::new();
    series(&fixture);

    delete(&fixture, &fixture.linked("weekly_20261221"), "following");
    assert_following_blocked(&fixture);
}

fn split_second(fixture: &Fixture) {
    edit(
        fixture,
        &fixture.linked("weekly_20261214"),
        "following",
        "Planning",
        9,
    );
}

#[test]
fn following_changes_with_existing_exceptions_are_preserved_as_conflicts() {
    let fixture = Fixture::new();
    series(&fixture);
    exceptions(&fixture);
    split_second(&fixture);

    assert_following_blocked(&fixture);
}

#[test]
fn following_changes_are_rejected_before_interrupted_writes() {
    for write in 0..4 {
        for applied in [false, true] {
            let fixture = Fixture::new();
            series(&fixture);
            exceptions(&fixture);
            split_second(&fixture);
            fixture.google.remote.lock().unwrap().interrupt = Some((write, applied));

            assert_following_blocked(&fixture);
        }
    }
}

#[test]
fn following_changes_remain_blocked_without_saved_progress() {
    let fixture = Fixture::new();
    series(&fixture);
    split_second(&fixture);
    fixture.execute("UPDATE sync_outbox SET progress = NULL");
    assert_following_blocked(&fixture);
}

#[test]
fn keep_local_cannot_restart_a_blocked_following_change() {
    let fixture = Fixture::new();
    series(&fixture);
    split_second(&fixture);
    assert_following_blocked(&fixture);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);

    let (id, revision): (String, String) = fixture
        .database
        .with(|connection| {
            Ok(
                connection.query_row("SELECT id, revision FROM sync_conflicts", [], |row| {
                    Ok((row.get(0)?, row.get(1)?))
                })?,
            )
        })
        .unwrap();
    assert!(matches!(
        fixture.engine.resolve_with_credential(
            &id,
            &revision,
            super::super::conflicts::ConflictResolution::KeepLocal,
            "token",
        ),
        Err(crate::database::Error::Invalid(_))
    ));
}
