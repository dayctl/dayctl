use super::*;

#[test]
fn a_blocked_move_recovers_and_the_waiting_edit_follows_it() {
    let fixture = blocked_by_the_previous_build("one");
    recover(&fixture);

    assert_eq!(
        fixture.placement(),
        (fixture.destination.clone(), fixture.destination.clone(), 0)
    );
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
    let writes = writes(&fixture);
    assert_eq!(writes.len(), 2, "{writes:?}");
    assert_eq!(writes[0].0, "POST");
    assert!(writes[0].1.contains("/calendars/from/events/"));
    assert!(writes[0].1.contains("destination=to"));
    assert_eq!(writes[1].0, "PATCH");
    assert!(writes[1].1.contains("/calendars/to/events/"));
    assert!(
        fixture
            .bodies
            .lock()
            .unwrap()
            .iter()
            .any(|body| body.contains("\"summary\":\"Renamed\""))
    );
}

#[test]
fn a_move_completed_elsewhere_is_adopted_without_another_request() {
    let fixture = fixture(200, LINK);
    fixture.request_move().unwrap();
    gone(&fixture, "from");
    fixture.sync();

    assert!(writes(&fixture).is_empty());
    assert_eq!(fixture.placement().0, fixture.destination);
    assert_eq!(fixture.count(EVENTS), 1);
}

#[test]
fn a_move_interrupted_after_google_accepted_it_completes_after_restart() {
    let mut fixture = fixture(503, LINK);
    fixture.request_move().unwrap();
    fixture.sync();
    fixture.execute("UPDATE sync_outbox SET status = 'processing', retry_after = NULL");
    let database = std::sync::Arc::new(Database::owning_process(
        fixture.directory.join("calendar.sqlite3"),
    ));
    let api = fixture.api();
    fixture.database = database.clone();
    fixture.engine = SyncEngine::with_api(database, api);
    gone(&fixture, "from");
    let sent = writes(&fixture).len();
    fixture.sync();

    assert_eq!(writes(&fixture).len(), sent);
    assert_eq!(fixture.placement().0, fixture.destination);
    assert_eq!(fixture.count(EVENTS), 1);
}

#[test]
fn a_blocked_move_does_not_hold_back_other_events() {
    let fixture = blocked_by_the_previous_build("two");
    let other = crate::events::model::EventInput {
        title: "Other".to_owned(),
        starts_at: "2026-12-15T09:00:00.000Z".to_owned(),
        ends_at: "2026-12-15T10:00:00.000Z".to_owned(),
        calendar_id: Some(fixture.destination.clone()),
        ..Default::default()
    };
    let created = fixture
        .database
        .with(|connection| crate::events::repository::create(connection, other))
        .unwrap();
    let remote_id = created.id.replace('-', "");
    fixture.reply(
        "GET",
        &format!("/calendars/to/events/{remote_id}"),
        404,
        "{}",
    );
    fixture.reply(
        "POST",
        "/calendars/to/events",
        200,
        &remote("other").to_string().replace(EVENT, "other"),
    );
    recover(&fixture);

    assert!(
        writes(&fixture)
            .iter()
            .any(|(method, url)| method == "POST" && url.contains("/calendars/to/events"))
    );
}

#[test]
fn keeping_the_local_version_of_a_changed_event_moves_it_and_sends_the_edit() {
    let fixture = blocked_by_the_previous_build("two");
    recover(&fixture);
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
    fixture
        .engine
        .resolve_with_credential(
            &id,
            &revision,
            super::super::conflicts::ConflictResolution::KeepLocal,
            "token",
        )
        .unwrap();
    fixture.sync();
    fixture.sync();

    assert_eq!(fixture.placement().0, fixture.destination);
    assert_eq!(fixture.placement().2, 0);
    assert_eq!(fixture.count(OPEN_CONFLICTS), 0);
    assert!(writes(&fixture).iter().any(|(method, _)| method == "PATCH"));
}
