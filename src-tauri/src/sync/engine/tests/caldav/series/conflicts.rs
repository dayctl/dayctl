use super::*;

#[test]
fn a_changed_series_is_never_overwritten_by_an_occurrence_edit() {
    let remote = ics("one", "Elsewhere", WEEKLY);
    let fixture = imported(vec![
        resource("\"9\"", &remote),
        resource("\"9\"", &remote),
        token("t1"),
    ]);

    fixture.rename(&fixture.occurrences()[0], "Mine").unwrap();
    fixture.sync().unwrap();

    assert_eq!(fixture.count("sync_conflicts"), 1);
    assert!(fixture.sent("PUT ").is_empty());
}

fn conflicted_series_rename(replies: Vec<Reply>) -> Fixture {
    let remote = ics("one", "Elsewhere", WEEKLY);
    let mut all: Vec<Reply> = (0..3).map(|_| resource("\"9\"", &remote)).collect();
    all.push(token("t1"));
    all.extend(replies);
    let fixture = imported(all);
    let mut request = fixture.whole_series(&fixture.occurrences()[0]);
    request["timeZone"] = json!("UTC");
    request["event"] = json!({
        "title": "Mine",
        "allDay": false,
        "startsAt": "2026-12-17T09:00:00.000Z",
        "endsAt": "2026-12-17T10:00:00.000Z",
    });
    fixture
        .database
        .with(|connection| {
            let request = serde_json::from_value(request).unwrap();
            crate::events::series_edit_request::update(connection, &request)
        })
        .unwrap();
    fixture.sync().unwrap();
    assert_eq!(fixture.count("sync_conflicts"), 1);
    fixture
}

fn resolve(engine: &SyncEngine, resolution: ConflictResolution) {
    let conflict = engine.list_conflicts(None).unwrap().remove(0);
    engine
        .resolve_with_credential(
            &conflict.summary.id,
            &conflict.summary.revision,
            resolution,
            "password",
        )
        .unwrap();
}

#[test]
fn keeping_the_local_series_writes_it_against_the_new_revision() {
    let remote = ics("one", "Elsewhere", WEEKLY);
    let fixture = conflicted_series_rename(vec![
        resource("\"9\"", &remote),
        resource("\"9\"", &remote),
        Reply::status("204 No Content"),
        resource("\"10\"", &ics("one", "Mine", WEEKLY)),
        token("t1"),
    ]);

    resolve(&fixture.engine, ConflictResolution::KeepLocal);
    fixture.sync().unwrap();

    assert_eq!(fixture.count("sync_conflicts"), 0);
    assert_eq!(fixture.count("sync_outbox"), 0);
    let puts = fixture.sent("PUT ");
    assert_eq!(puts[0].0.as_deref(), Some("\"9\""));
    assert!(puts[0].1.contains("SUMMARY:Mine\r\n"));
}

#[test]
fn using_the_remote_series_writes_nothing() {
    let remote = ics("one", "Elsewhere", WEEKLY);
    let fixture = conflicted_series_rename(vec![resource("\"9\"", &remote), token("t1")]);

    resolve(&fixture.engine, ConflictResolution::UseRemote);

    assert_eq!(fixture.count("sync_conflicts"), 0);
    assert_eq!(fixture.count("sync_outbox"), 0);
    assert!(fixture.sent("PUT ").is_empty());
}
