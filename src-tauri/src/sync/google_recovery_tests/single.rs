use super::*;

#[test]
fn an_unmarked_event_with_equal_content_is_not_adopted() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    let id = remote_id(&event);
    fixture.google.seed(json!({"id": id, "summary": "Draft",
        "start": {"dateTime": "2026-12-14T09:00:00.000Z"},
        "end": {"dateTime": "2026-12-14T10:00:00.000Z"}}));
    let before = fixture.google.event(&id);

    fixture.sync();

    assert_eq!(fixture.google.event(&id), before);
    assert_eq!(fixture.count(CONFLICTS), 1);
}

#[test]
fn a_change_between_inspection_and_the_recovering_write_is_not_overwritten() {
    for recurrence in [None, Some("RRULE:FREQ=DAILY;COUNT=2")] {
        let fixture = Fixture::new();
        let event = fixture.create("Draft");
        if let Some(rule) = recurrence {
            fixture.execute(&format!(
                "UPDATE sync_outbox SET mutation = json_set(mutation, '$.mutation.recurrence',
                 json('{{\"rules\":[\"{rule}\"],\"time_zone\":\"UTC\"}}'))"
            ));
        }
        lose_first_response(&fixture);
        fixture.update(&event.id, input(None, "Edited here", 9));
        let id = remote_id(&event);
        fixture.google.remote.lock().unwrap().after_read =
            Some((id.clone(), json!({"summary": "Edited elsewhere"})));

        retry(&fixture);
        retry(&fixture);

        assert_eq!(fixture.google.event(&id)["summary"], "Edited elsewhere");
        assert_eq!(fixture.count(CONFLICTS), 1);
    }
}

#[test]
fn engines_retrying_one_creation_at_once_send_it_once() {
    for _ in 0..5 {
        let fixture = Fixture::new();
        let event = fixture.create("Draft");
        let engine = |database: Arc<Database>| {
            let api = GoogleApi::with_base_url(&fixture.google.base(), false).unwrap();
            SyncEngine::with_api(database, api)
        };
        let engines = [
            engine(Arc::clone(&fixture.database)),
            engine(Arc::new(Database::new(fixture.database_path()))),
        ];
        let barrier = Barrier::new(engines.len());

        thread::scope(|scope| {
            for engine in &engines {
                scope.spawn(|| {
                    barrier.wait();
                    let _ = engine.sync_account_with_credential(&fixture.account, "token");
                });
            }
        });
        engine(Arc::new(Database::new(fixture.database_path())))
            .sync_account_with_credential(&fixture.account, "token")
            .unwrap();

        let posted = fixture.google.remote.lock().unwrap();
        assert_eq!(posted.requests.iter().filter(|it| *it == "POST").count(), 1);
        drop(posted);
        assert_eq!(fixture.google.only_event()["id"], remote_id(&event));
        fixture.assert_settled();
        assert_eq!(fixture.count("SELECT count(*) FROM events"), 1);
        assert_eq!(
            fixture.count("SELECT count(*) FROM external_event_links WHERE etag IS NOT NULL"),
            1
        );
    }
}

#[test]
fn an_edit_of_a_series_deleted_elsewhere_does_not_recreate_it() {
    for scope in ["occurrence", "following", "series"] {
        let fixture = Fixture::new();
        series(&fixture);
        edit(
            &fixture,
            &fixture.linked("weekly_20261214"),
            scope,
            "Planning",
            9,
        );
        remove_series(&fixture);

        fixture.sync();
        assert_eq!(fixture.count(CONFLICTS), 1, "{scope}");
        if scope != "occurrence" {
            let (id, revision): (String, String) = fixture
                .database
                .with(|connection| {
                    Ok(connection.query_row(
                        "SELECT id, revision FROM sync_conflicts",
                        [],
                        |row| Ok((row.get(0)?, row.get(1)?)),
                    )?)
                })
                .unwrap();
            let kept = fixture.engine.resolve_with_credential(
                &id,
                &revision,
                ConflictResolution::KeepLocal,
                "token",
            );
            assert!(kept.is_err(), "{scope}");
            resolve(&fixture, ConflictResolution::UseRemote);
            retry(&fixture);
            assert!(fixture.google.remote.lock().unwrap().events.is_empty());
            assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
        }
    }
}

#[test]
fn deleting_a_series_already_deleted_elsewhere_settles() {
    for scope in ["following", "series"] {
        let fixture = Fixture::new();
        series(&fixture);
        delete(&fixture, &fixture.linked("weekly_20261214"), scope);
        remove_series(&fixture);

        fixture.sync();

        if scope == "following" {
            assert!(fixture.google.remote.lock().unwrap().events.is_empty());
            assert_eq!(fixture.count(CONFLICTS), 1);
            assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
        } else {
            assert!(fixture.google.remote.lock().unwrap().events.is_empty());
            fixture.assert_settled();
        }
    }
}
