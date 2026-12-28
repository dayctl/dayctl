use std::thread;

use tiny_http::{Response as StubResponse, Server};

use crate::calendars::model::RenameScope;
use crate::providers::google::{GoogleApi, GoogleEvent, GoogleProvider, map_google_event};
use crate::providers::{CalendarProvider, ProviderCredential};

#[test]
fn adapter_owns_calendar_discovery_mapping_and_pagination() {
    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let handle = thread::spawn(move || {
        for body in [
            r##"{"items":[{"id":"primary","summary":"Primary","accessRole":"owner","backgroundColor":"#336699"}],"nextPageToken":"second"}"##,
            r#"{"items":[{"id":"shared","summary":"Shared","accessRole":"reader"},{"id":"team","summary":"Team","accessRole":"writerWithoutPrivateAccess"}]}"#,
        ] {
            let request = server.recv().unwrap();
            assert!(request.url().contains("calendarList"));
            assert!(request.url().contains("maxResults=250"));
            request.respond(StubResponse::from_string(body)).unwrap();
        }
    });
    let api = GoogleApi::with_base_url(&format!("http://{address}/calendar/v3/"), false).unwrap();
    let provider = GoogleProvider::with_api(api, None);
    let mut credential = ProviderCredential::new("account-id", "subject", "access-token".into());
    let calendars = provider.discover_calendars(&mut credential).unwrap();
    assert_eq!(calendars.len(), 3);
    assert_eq!(calendars[0].provider_calendar_id, "primary");
    assert_eq!(calendars[0].color.as_deref(), Some("#336699"));
    assert_eq!(
        calendars[0].access_level,
        crate::calendars::model::AccessLevel::Owner
    );
    assert_eq!(
        calendars[1].access_level,
        crate::calendars::model::AccessLevel::Reader
    );
    assert_eq!(
        calendars[2].access_level,
        crate::calendars::model::AccessLevel::Writer
    );
    handle.join().unwrap();
}

#[test]
fn private_events_without_details_are_shown_as_busy_and_locked() {
    let map = |extra: serde_json::Value| {
        let mut event = serde_json::json!({
            "id": "private",
            "status": "confirmed",
            "visibility": "private",
            "start": { "date": "2026-12-14" },
            "end": { "date": "2026-12-15" },
        });
        for (key, value) in extra.as_object().unwrap() {
            event[key] = value.clone();
        }
        let event: GoogleEvent = serde_json::from_value(event).unwrap();
        let mapped = map_google_event(event, false).unwrap();
        let payload: serde_json::Value = serde_json::from_str(&mapped.provider_payload).unwrap();
        (mapped.event.unwrap().title, payload["locked"] == true)
    };

    assert_eq!(map(serde_json::json!({})), ("Busy".to_owned(), true));
    for own in [
        serde_json::json!({ "summary": "Mine" }),
        serde_json::json!({ "creator": { "self": true } }),
        serde_json::json!({ "visibility": "default" }),
    ] {
        assert!(!map(own).1);
    }
}

#[test]
fn a_rename_patches_the_shared_or_the_personal_name() {
    for (scope, path, field) in [
        (RenameScope::Shared, "/calendars/team", "summary"),
        (
            RenameScope::Personal,
            "/users/me/calendarList/team",
            "summaryOverride",
        ),
    ] {
        let server = Server::http("127.0.0.1:0").unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let handle = thread::spawn(move || {
            let mut request = server.recv().unwrap();
            let mut body = String::new();
            request.as_reader().read_to_string(&mut body).unwrap();
            assert!(request.url().contains(path));
            let body: serde_json::Value = serde_json::from_str(&body).unwrap();
            assert_eq!(body[field], "Crew");
            request.respond(StubResponse::from_string("{}")).unwrap();
        });
        let api =
            GoogleApi::with_base_url(&format!("http://{address}/calendar/v3/"), false).unwrap();
        let provider = GoogleProvider::with_api(api, None);
        let mut credential = ProviderCredential::new("account-id", "subject", "token".into());
        CalendarProvider::rename_calendar(&provider, &mut credential, "team", scope, "Crew")
            .unwrap();
        handle.join().unwrap();
    }
}
