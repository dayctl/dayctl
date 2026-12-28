mod interruption;

use super::*;

#[test]
fn following_changes_are_preserved_before_every_remote_write_boundary() {
    for boundary in 0..4 {
        for applied in [false, true] {
            let fixture = Fixture::new();
            series(&fixture);
            exceptions(&fixture);
            edit(
                &fixture,
                &fixture.linked("weekly_20261214"),
                "following",
                "Planning",
                9,
            );
            fixture.google.remote.lock().unwrap().interrupt = Some((boundary, applied));
            let events = fixture.google.remote.lock().unwrap().events.clone();
            let writes = fixture.google.writes();

            fixture.sync();

            assert_eq!(fixture.google.remote.lock().unwrap().events, events);
            assert_eq!(fixture.google.writes(), writes);
            assert_eq!(fixture.count(CONFLICTS), 1);
            assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
        }
    }
}

#[test]
fn a_concurrent_exception_change_before_truncation_stops_the_split() {
    let fixture = Fixture::new();
    series(&fixture);
    exceptions(&fixture);
    edit(
        &fixture,
        &fixture.linked("weekly_20261214"),
        "following",
        "Planning",
        9,
    );
    let mut exception = fixture.google.event("weekly_20261221");
    exception["summary"] = json!("Changed by another client");
    fixture.google.seed(exception);
    let before = fixture.google.remote.lock().unwrap().events.clone();
    let writes = fixture.google.writes();
    fixture.sync();

    assert_eq!(fixture.google.remote.lock().unwrap().events, before);
    assert_eq!(fixture.count(CONFLICTS), 1);
    assert_eq!(fixture.google.remote.lock().unwrap().events, before);
    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(
        fixture.google.event("weekly")["recurrence"],
        json!(["RRULE:FREQ=WEEKLY;COUNT=4"])
    );
}

#[test]
fn a_blocked_following_change_cannot_be_retried_as_keep_local() {
    let fixture = Fixture::new();
    series(&fixture);
    edit(
        &fixture,
        &fixture.linked("weekly_20261214"),
        "following",
        "Planning",
        9,
    );
    fixture.sync();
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

    assert!(
        fixture
            .engine
            .resolve_with_credential(&id, &revision, ConflictResolution::KeepLocal, "token")
            .is_err()
    );
    assert_eq!(fixture.count(CONFLICTS), 1);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
}

#[test]
fn following_changes_remain_conflicted_after_restart() {
    for write in 0..4 {
        for applied in [false, true] {
            let fixture = Fixture::new();
            series(&fixture);
            exceptions(&fixture);
            edit(
                &fixture,
                &fixture.linked("weekly_20261214"),
                "following",
                "Planning",
                9,
            );
            fixture.google.remote.lock().unwrap().interrupt = Some((write, applied));
            fixture.sync();
            fixture.execute("UPDATE sync_outbox SET status = 'processing', retry_after = NULL;");

            let api = GoogleApi::with_base_url(&fixture.google.base(), false).unwrap();
            let database = Arc::new(Database::owning_process(fixture.database_path()));
            SyncEngine::with_api(database, api)
                .sync_account_with_credential(&fixture.account, "token")
                .unwrap();

            assert_eq!(fixture.count(CONFLICTS), 1);
            assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
            let remote = fixture.google.remote.lock().unwrap();
            let masters = remote
                .events
                .values()
                .filter(|event| event.get("recurrence").is_some())
                .count();
            assert_eq!(masters, 1, "{write} {applied}");
        }
    }
}
