use super::*;

#[test]
fn a_change_is_claimed_once_and_never_after_its_event_conflicts() {
    let fixture = Fixture::new();
    fixture.create("Draft");
    let target = targets(&fixture.database, &fixture.account).remove(0);
    let item = fixture
        .database
        .with(|connection| repository::pending_outbox(connection, &target))
        .unwrap()
        .remove(0);
    let claim = || {
        fixture
            .database
            .with(|connection| repository::claim_outbox(connection, &item))
            .unwrap()
    };
    assert!(claim().is_some());
    assert!(claim().is_none());

    fixture
        .database
        .with(|connection| repository::record_outbox_conflict(connection, &item, None))
        .unwrap();
    fixture.execute("UPDATE sync_outbox SET status = 'pending'");

    assert!(claim().is_none());
}

#[test]
fn an_interrupted_send_stays_held_after_a_restart() {
    let (fixture, event) = conflicted();
    fixture.update(&event.id, input(None, "Newer", 10));
    fixture.execute("UPDATE sync_outbox SET status = 'processing'");
    let reopened = Arc::new(Database::owning_process(fixture.database_path()));
    let target = targets(&reopened, &fixture.account).remove(0);

    let pending = reopened
        .with(|connection| repository::pending_outbox(connection, &target))
        .unwrap();

    assert!(pending.is_empty());
}

#[test]
fn keeping_an_untitled_local_version_sends_no_placeholder() {
    let fixture = Fixture::new();
    fixture.google.seed(json!({"id": "untitled"}));
    fixture.sync();
    let id: String = fixture
        .database
        .with(|connection| Ok(connection.query_row("SELECT id FROM events", [], |row| row.get(0))?))
        .unwrap();
    let mut remote = fixture.google.event("untitled");
    remote["location"] = json!("Theirs");
    remote["start"]["dateTime"] = json!("2026-12-14T15:00:00Z");
    remote["end"]["dateTime"] = json!("2026-12-14T16:00:00Z");
    fixture.google.seed(remote);
    fixture.update(&id, input(None, "", 12));
    fixture.sync();

    let (conflict, revision) = revision(&fixture);
    fixture
        .database
        .with(|connection| {
            let record = conflicts::load_for_resolution(connection, &conflict, &revision)?;
            let remote = RemoteEvent {
                provider_event_id: "untitled".to_owned(),
                etag: fixture.google.event("untitled")["etag"]
                    .as_str()
                    .map(str::to_owned),
                payload: fixture.google.event("untitled").to_string(),
                recurrence: None,
                content: None,
                deleted: false,
                created_at: None,
                updated_at: None,
            };
            conflicts::apply(
                connection,
                &record,
                &revision,
                ConflictResolution::KeepLocal,
                Some(&remote),
            )
        })
        .unwrap();
    fixture.sync();

    let remote = fixture.google.event("untitled");
    assert_eq!(remote["summary"].as_str().unwrap_or_default(), "");
    assert_eq!(remote["start"]["dateTime"], "2026-12-14T12:00:00.000Z");
    fixture.assert_settled();
}
