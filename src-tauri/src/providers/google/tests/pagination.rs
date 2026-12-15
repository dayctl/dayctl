use std::thread;

use tiny_http::{Response as StubResponse, Server};

use super::fixtures::stub;
use crate::providers::SyncReason;
use crate::providers::google::{GoogleApi, MAX_RESPONSE_BYTES, provider_error};

#[test]
fn production_adapter_deserializes_and_paginates_real_event_json() {
    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let handle = thread::spawn(move || {
        for body in [
            r#"{"items":[{"id":"one","status":"confirmed","etag":"\"a\"","summary":"First","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextPageToken":"page/2"}"#,
            r#"{"items":[{"id":"two","status":"cancelled","start":{"dateTime":"2026-12-07T09:00:00+01:00"},"end":{"dateTime":"2026-12-07T10:00:00+01:00"}}],"nextSyncToken":"opaque"}"#,
        ] {
            let request = server.recv().unwrap();
            assert!(
                request.url().contains("calendar%40example.com")
                    || request.url().contains("calendar@example.com")
            );
            request.respond(StubResponse::from_string(body)).unwrap();
        }
    });
    let api = GoogleApi::with_base_url(&format!("http://{address}/calendar/v3/"), false).unwrap();
    let first = api
        .list_events_page("safe", "calendar@example.com", None, None)
        .unwrap();
    assert_eq!(first.items[0]["summary"].as_str(), Some("First"));
    assert_eq!(first.next_page_token.as_deref(), Some("page/2"));
    let next = api
        .list_events_page(
            "safe",
            "calendar@example.com",
            None,
            first.next_page_token.as_deref(),
        )
        .unwrap();
    assert_eq!(next.items[0]["status"].as_str(), Some("cancelled"));
    assert_eq!(
        next.items[0]["start"]["dateTime"].as_str(),
        Some("2026-12-07T09:00:00+01:00")
    );
    assert_eq!(next.next_sync_token.as_deref(), Some("opaque"));
    handle.join().unwrap();
}

#[test]
fn an_oversized_page_is_requested_again_smaller_and_one_oversized_event_fails() {
    let large = "x".repeat(MAX_RESPONSE_BYTES as usize + 1);
    let (api, handle) = stub(vec![
        ("maxResults=250", 200, large.clone()),
        (
            "maxResults=50",
            200,
            r#"{"items":[],"nextSyncToken":"t"}"#.to_owned(),
        ),
    ]);
    let page = api.list_events_page("token", "work", None, None).unwrap();
    assert_eq!(page.next_sync_token.as_deref(), Some("t"));
    handle.join().unwrap();

    let (api, handle) = stub(vec![
        ("maxResults=250", 200, large.clone()),
        ("maxResults=50", 200, large.clone()),
        ("maxResults=10", 200, large.clone()),
        ("maxResults=1", 200, large),
    ]);
    let error = api
        .list_events_page("token", "work", None, None)
        .unwrap_err();
    assert_eq!(provider_error(error).reason, SyncReason::ResponseTooLarge);
    handle.join().unwrap();
}
