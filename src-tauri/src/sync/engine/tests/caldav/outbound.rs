use super::*;

#[test]
fn an_edit_is_written_conditionally_and_keeps_unknown_properties() {
    let body = ics("one", "One", "");
    let changed = ics("one", "Renamed", "");
    let mut replies = full("t1", &[("one.ics", "\"1\"", &body)]);
    replies.extend([
        resource("\"1\"", &body),
        Reply::status("204 No Content"),
        resource("\"2\"", &changed),
        token("t1"),
    ]);
    let fixture = fixture(replies);

    fixture.sync().unwrap();
    fixture.rename(&fixture.event_id(), "Renamed").unwrap();
    fixture.sync().unwrap();

    assert_eq!(fixture.count("sync_outbox"), 0);
    let requests = fixture.server.finish();
    let put = requests
        .iter()
        .find(|request| request.line.starts_with("PUT /dav/cal/one.ics "))
        .unwrap();
    assert_eq!(put.header("if-match"), Some("\"1\""));
    let sent = String::from_utf8(put.body.clone()).unwrap();
    assert!(sent.contains("SUMMARY:Renamed\r\n") && sent.contains("X-KEEP:yes\r\n"));
}

#[test]
fn a_remote_change_becomes_a_conflict_instead_of_being_overwritten() {
    let body = ics("one", "One", "");
    let remote = ics("one", "Remote", "");
    let mut replies = full("t1", &[("one.ics", "\"1\"", &body)]);
    replies.extend([
        resource("\"9\"", &remote),
        resource("\"9\"", &remote),
        token("t1"),
    ]);
    let fixture = fixture(replies);

    fixture.sync().unwrap();
    fixture.rename(&fixture.event_id(), "Local").unwrap();
    fixture.sync().unwrap();

    assert_eq!(fixture.count("sync_conflicts"), 1);
    assert_eq!(fixture.titles(), ["Local"]);
    assert!(
        fixture
            .server
            .finish()
            .iter()
            .all(|request| !request.line.starts_with("PUT "))
    );
}

#[test]
fn an_interrupted_create_is_recognized_on_retry_without_a_duplicate() {
    let [listed, _] = inventory(&[]);
    let mut replies = vec![token("t1"), listed];
    replies.push(Reply::status("503 Unavailable"));
    let fixture = fixture(replies);
    fixture.sync().unwrap();
    let event = fixture
        .database
        .with(|connection| {
            crate::events::repository::create(
                connection,
                EventInput {
                    calendar_id: Some(fixture.calendar_id.clone()),
                    title: "New".to_owned(),
                    all_day: true,
                    starts_at: "2026-12-17".to_owned(),
                    ends_at: "2026-12-18".to_owned(),
                    location: None,
                    description: None,
                },
            )
        })
        .unwrap();

    let _ = fixture.sync();

    assert_eq!(fixture.count("sync_outbox"), 1);
    assert_eq!(fixture.titles(), ["New"]);
    let requests = fixture.server.finish();
    let name = format!("PUT /dav/cal/{}_dayctl.ics ", event.id.replace('-', ""));
    let put = requests
        .iter()
        .find(|request| request.line.starts_with(&name))
        .unwrap();
    assert_eq!(put.header("if-none-match"), Some("*"));
}

#[test]
fn a_conflict_can_be_resolved_with_the_server_version() {
    let remote = ics("one", "Remote", "");
    let fixture = Fixture::conflicted(vec![resource("\"9\"", &remote)]);

    fixture.resolve(crate::sync::conflicts::ConflictResolution::UseRemote);

    assert_eq!(fixture.titles(), ["Remote"]);
    assert_eq!(fixture.count("sync_conflicts"), 0);
    assert_eq!(fixture.count("sync_outbox"), 0);
}

#[test]
fn a_conflict_can_be_resolved_with_the_local_version() {
    let remote = ics("one", "Remote", "");
    let local = ics("one", "Local", "");
    let fixture = Fixture::conflicted(vec![
        resource("\"9\"", &remote),
        resource("\"9\"", &remote),
        Reply::status("204 No Content"),
        resource("\"10\"", &local),
        token("t1"),
    ]);

    fixture.resolve(crate::sync::conflicts::ConflictResolution::KeepLocal);
    fixture.sync().unwrap();

    assert_eq!(fixture.titles(), ["Local"]);
    assert_eq!(fixture.count("sync_conflicts"), 0);
    let requests = fixture.server.finish();
    let put = requests
        .iter()
        .find(|request| request.line.starts_with("PUT "))
        .unwrap();
    assert_eq!(put.header("if-match"), Some("\"9\""));
}

#[test]
fn a_deletion_is_conditional() {
    let body = ics("one", "One", "");
    let mut replies = full("t1", &[("one.ics", "\"1\"", &body)]);
    replies.extend([Reply::status("204 No Content"), token("t1")]);
    let fixture = fixture(replies);

    fixture.sync().unwrap();
    fixture.delete().unwrap();
    fixture.sync().unwrap();

    assert_eq!(fixture.count("sync_outbox"), 0);
    let requests = fixture.server.finish();
    let delete = requests
        .iter()
        .find(|request| request.line.starts_with("DELETE /dav/cal/one.ics "))
        .unwrap();
    assert_eq!(delete.header("if-match"), Some("\"1\""));
}
