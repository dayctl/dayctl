use super::*;

#[test]
fn imports_then_applies_only_reported_changes() {
    let first = ics("one", "One", "");
    let second = ics("two", "Two", "");
    let renamed = ics("one", "Renamed", "");
    let [_, loaded] = inventory(&[("one.ics", "\"2\"", &renamed)]);
    let mut replies = full(
        "t1",
        &[("one.ics", "\"1\"", &first), ("two.ics", "\"1\"", &second)],
    );
    replies.push(token("t1"));
    replies.push(token("t2"));
    replies.push(delta(
        "t2",
        &(response("/dav/cal/one.ics", "<getetag>\"2\"</getetag>") + &gone("two.ics")),
    ));
    replies.push(loaded);
    let fixture = fixture(replies);

    assert_eq!(fixture.sync().unwrap().inserted, 2);
    fixture.sync().unwrap();
    assert_eq!(fixture.titles(), ["One", "Two"]);
    assert_eq!(fixture.sync().unwrap().deleted, 1);
    assert_eq!(fixture.titles(), ["Renamed"]);

    let requests = fixture.server.finish();
    assert_eq!(requests.len(), 7);
    assert!(String::from_utf8_lossy(&requests[5].body).contains("<d:sync-token>t1</d:sync-token>"));
    assert!(!String::from_utf8_lossy(&requests[6].body).contains("two.ics"));
}

#[test]
fn a_rejected_change_token_falls_back_to_comparing_etags() {
    let first = ics("one", "One", "");
    let second = ics("two", "Two", "");
    let added = ics("two", "Two", "");
    let mut replies = full("t1", &[("one.ics", "\"1\"", &first)]);
    replies.push(token("t2"));
    replies.push(Reply::status("403 Forbidden"));
    let [listed, _] = inventory(&[("one.ics", "\"1\"", &first), ("two.ics", "\"1\"", &second)]);
    let [_, loaded] = inventory(&[("two.ics", "\"1\"", &added)]);
    replies.extend([listed, loaded]);
    let fixture = fixture(replies);

    fixture.sync().unwrap();
    fixture.sync().unwrap();

    assert_eq!(fixture.titles(), ["One", "Two"]);
    let requests = fixture.server.finish();
    assert!(!String::from_utf8_lossy(&requests.last().unwrap().body).contains("one.ics"));
}

#[test]
fn an_oversized_batch_is_split_and_an_oversized_resource_is_reported() {
    let body = ics("one", "One", "");
    let huge = "x".repeat(4 * 1024 * 1024 + 1);
    let names = [
        ("big.ics", "\"1\"", body.as_str()),
        ("one.ics", "\"1\"", body.as_str()),
    ];
    let [listed, _] = inventory(&names);
    let [_, loaded] = inventory(&names[1..]);
    let oversized = || Reply::new("207 Multi-Status", "", huge.as_bytes());
    let fixture = fixture(vec![
        token("t1"),
        listed,
        oversized(),
        oversized(),
        Reply::new("200 OK", "ETag: \"1\"\r\n", huge.as_bytes()),
        loaded,
    ]);

    let report = fixture.sync().unwrap();

    assert_eq!(report.outcome, SyncOutcome::Failed);
    assert_eq!(fixture.titles(), ["One"]);
}

#[test]
fn an_incomplete_response_deletes_nothing() {
    let body = ics("one", "One", "");
    let mut replies = full("t1", &[("one.ics", "\"1\"", &body)]);
    replies.push(token("t2"));
    replies.push(token("t2"));
    let [listed, _] = inventory(&[("one.ics", "\"2\"", &body)]);
    replies.push(listed);
    replies.push(multistatus(""));
    let fixture = fixture(replies);

    fixture.sync().unwrap();
    let report = fixture.sync().unwrap();

    assert_eq!(report.outcome, SyncOutcome::Failed);
    assert_eq!(fixture.titles(), ["One"]);
}

#[test]
fn an_unsupported_resource_is_reported_and_keeps_its_earlier_events() {
    let supported = ics("one", "One", "");
    let unsupported = ics("one", "One", "RRULE:FREQ=HOURLY\r\n");
    let mut replies = full("t1", &[("one.ics", "\"1\"", &supported)]);
    replies.push(token("t2"));
    replies.extend(full("t2", &[("one.ics", "\"2\"", &unsupported)]));
    let fixture = fixture(replies);

    fixture.sync().unwrap();
    let report = fixture.sync().unwrap();

    assert_eq!(report.outcome, SyncOutcome::Failed);
    assert_eq!(fixture.titles(), ["One"]);
}

#[test]
fn a_server_without_change_tokens_is_read_completely_each_time() {
    let body = ics("one", "One", "");
    let mut replies = full("", &[("one.ics", "\"1\"", &body)]);
    replies.push(token(""));
    replies.extend(full("", &[]));
    let fixture = fixture(replies);

    fixture.sync().unwrap();
    assert_eq!(fixture.sync().unwrap().deleted, 1);
    assert!(fixture.titles().is_empty());
}

#[test]
fn a_differently_encoded_href_is_the_same_resource() {
    let body = ics("one", "One", "");
    let [listed, _] = inventory(&[("a%40b.ics", "\"1\"", &body)]);
    let [_, loaded] = inventory(&[("a@b.ics", "\"1\"", &body)]);
    let fixture = fixture(vec![token("t1"), listed, loaded]);

    fixture.sync().unwrap();

    assert_eq!(fixture.titles(), ["One"]);
}
