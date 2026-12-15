use std::thread;

use tiny_http::{Response as StubResponse, Server};

use crate::providers::ProviderCredential;
use crate::providers::google::{GoogleApi, GoogleProvider};

#[test]
fn adapter_owns_calendar_discovery_mapping_and_pagination() {
    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let handle = thread::spawn(move || {
        for body in [
            r##"{"items":[{"id":"primary","summary":"Primary","accessRole":"owner","backgroundColor":"#336699"}],"nextPageToken":"second"}"##,
            r#"{"items":[{"id":"shared","summary":"Shared","accessRole":"reader"}]}"#,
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
    assert_eq!(calendars.len(), 2);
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
    handle.join().unwrap();
}
