use super::*;

#[test]
fn recurring_instances_across_pages_are_stored_and_visible_in_ranges() {
    let first = [
        instance("daily", "2026-12-14", "Standup", 9, 0),
        instance("daily", "2026-12-15", "Standup", 9, 0),
        all_day_instance("holiday", "2026-12-25", "Holiday", "2026-12-26"),
    ];
    let second = [
        instance("weekly", "2026-12-16", "Review", 14, 30),
        instance("weekly", "2026-12-23", "Review", 14, 30),
        json!({"id": "plain", "etag": "p", "status": "confirmed", "summary": "Lunch",
            "start": {"dateTime": "2026-12-14T12:00:00Z"}, "end": {"dateTime": "2026-12-14T13:00:00Z"}}),
    ];
    let (base, worker) = serve(vec![
        ("singleEvents=true", page(&first, Some("page-two"), None)),
        ("pageToken=page-two", page(&second, None, Some("token-one"))),
    ]);
    let (_temp, database, engine, account) = setup(&base);

    let report = engine
        .sync_account_with_credential(&account, "token")
        .unwrap();

    assert_eq!(report.inserted, 6);
    let titles = visible(&database, "2026-12-14", "2026-12-28", "UTC");
    assert_eq!(titles.len(), 6);
    assert!(titles.iter().any(|(title, _)| title == "Holiday"));
    worker.join().unwrap();
}

#[test]
fn incremental_changes_add_move_modify_and_cancel_instances_without_duplicates() {
    let initial = [
        instance("daily", "2026-12-14", "Standup", 9, 0),
        instance("daily", "2026-12-15", "Standup", 9, 0),
        all_day_instance("holiday", "2026-12-25", "Holiday", "2026-12-26"),
    ];
    let mut moved = instance("daily", "2026-12-15", "Standup (moved)", 9, 0);
    moved["etag"] = json!("\"moved\"");
    moved["start"] = json!({"dateTime": "2026-12-15T16:00:00+01:00", "timeZone": "Europe/Prague"});
    moved["end"] = json!({"dateTime": "2026-12-15T17:00:00+01:00", "timeZone": "Europe/Prague"});
    let cancelled = json!({"id": "daily_20261214T090000Z", "etag": "\"gone\"", "status": "cancelled",
        "recurringEventId": "daily", "originalStartTime": {"dateTime": "2026-12-14T09:00:00Z"}});
    let added = instance("daily", "2026-12-16", "Standup", 9, 0);
    let (base, worker) = serve(vec![
        ("singleEvents=true", page(&initial, None, Some("t1"))),
        (
            "syncToken=t1",
            page(&[moved, cancelled, added], None, Some("t2")),
        ),
        ("syncToken=t2", page(&[], None, Some("t3"))),
    ]);
    let (_temp, database, engine, account) = setup(&base);

    engine
        .sync_account_with_credential(&account, "token")
        .unwrap();
    let before = event_ids(&database);
    let report = engine
        .sync_account_with_credential(&account, "token")
        .unwrap();
    engine
        .sync_account_with_credential(&account, "token")
        .unwrap();

    assert_eq!((report.inserted, report.updated, report.deleted), (1, 1, 1));
    let after = event_ids(&database);
    assert_eq!(after.len(), 3);
    let id_of = |title: &str, list: &[(String, String)]| {
        list.iter()
            .find(|(name, _)| name == title)
            .map(|(_, id)| id.clone())
    };
    assert_eq!(id_of("Holiday", &before), id_of("Holiday", &after));
    assert_eq!(
        visible(&database, "2026-12-14", "2026-12-18", "Europe/Prague"),
        [
            (
                "Standup (moved)".to_owned(),
                "2026-12-15T15:00:00.000Z".to_owned()
            ),
            ("Standup".to_owned(), "2026-12-16T09:00:00.000Z".to_owned()),
        ]
    );
    assert_eq!(
        count(&database, "SELECT count(*) FROM external_event_links"),
        4
    );
    worker.join().unwrap();
}

#[test]
fn recovered_instances_survive_a_restart() {
    let items = [instance("daily", "2026-12-14", "Standup", 9, 0)];
    let (base, worker) = serve(vec![("singleEvents=true", page(&items, None, Some("t1")))]);
    let (temp, database, engine, account) = setup(&base);
    engine
        .sync_account_with_credential(&account, "token")
        .unwrap();
    drop(engine);
    drop(database);

    let reopened = Database::new(temp.path());

    assert_eq!(
        visible(&reopened, "2026-12-14", "2026-12-15", "UTC").len(),
        1
    );
    worker.join().unwrap();
}

#[test]
fn a_malformed_or_interrupted_response_keeps_cached_instances_and_the_cursor() {
    let initial = [instance("daily", "2026-12-14", "Standup", 9, 0)];
    let broken = json!({"id": "daily_x", "etag": "e", "status": "confirmed", "summary": "Bad"});
    let (base, worker) = serve(vec![
        ("singleEvents=true", page(&initial, None, Some("t1"))),
        ("syncToken=t1", page(&[broken], None, Some("t2"))),
        ("syncToken=t1", "{".to_owned()),
    ]);
    let (_temp, database, engine, account) = setup(&base);
    engine
        .sync_account_with_credential(&account, "token")
        .unwrap();

    let malformed = engine
        .sync_account_with_credential(&account, "token")
        .unwrap();
    database
        .with(|connection| {
            Ok(connection.execute("UPDATE calendar_sync_state SET retry_after = NULL", [])?)
        })
        .unwrap();
    let truncated = engine
        .sync_account_with_credential(&account, "token")
        .unwrap();

    assert_ne!(malformed.outcome, super::super::SyncOutcome::Successful);
    assert_ne!(truncated.outcome, super::super::SyncOutcome::Successful);
    assert_eq!(token(&database).as_deref(), Some("t1"));
    assert_eq!(
        visible(&database, "2026-12-14", "2026-12-15", "UTC").len(),
        1
    );
    worker.join().unwrap();
}

#[test]
fn an_expired_cursor_rebuilds_without_losing_identity() {
    let initial = [instance("daily", "2026-12-14", "Standup", 9, 0)];
    let rebuilt = [
        instance("daily", "2026-12-14", "Standup", 9, 0),
        instance("daily", "2026-12-15", "Standup", 9, 0),
    ];
    let (base, worker) = serve(vec![
        ("singleEvents=true", page(&initial, None, Some("t1"))),
        ("syncToken=t1", "GONE".to_owned()),
        ("singleEvents=true", page(&rebuilt, None, Some("t2"))),
    ]);
    let (_temp, database, engine, account) = setup(&base);
    engine
        .sync_account_with_credential(&account, "token")
        .unwrap();
    let first = event_ids(&database);
    engine
        .sync_account_with_credential(&account, "token")
        .unwrap();

    let after = event_ids(&database);
    assert_eq!(after.len(), 2);
    assert!(after.iter().any(|entry| first.contains(entry)));
    assert_eq!(token(&database).as_deref(), Some("t2"));
    worker.join().unwrap();
}
