use std::thread;

use tiny_http::{Response as StubResponse, Server};

use crate::providers::google::GoogleApi;

pub(super) fn stub(
    responses: Vec<(&'static str, u16, String)>,
) -> (GoogleApi, thread::JoinHandle<()>) {
    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let handle = thread::spawn(move || {
        for (query, status, body) in responses {
            let request = server.recv().unwrap();
            assert!(request.url().contains(query), "{}", request.url());
            let response = StubResponse::from_string(body).with_status_code(status);
            request.respond(response).unwrap();
        }
    });
    let api = GoogleApi::with_base_url(&format!("http://{address}/calendar/v3/"), false).unwrap();
    (api, handle)
}
