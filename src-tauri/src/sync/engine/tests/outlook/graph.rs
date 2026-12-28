use super::super::*;
use crate::accounts::credentials::{CredentialError, CredentialStore};
use crate::accounts::token::{TokenFailure, TokenGrant, TokenRefresher};
use crate::providers::ProviderCredentialIdentity;
use serde_json::Value;
use std::sync::Mutex;
use std::time::Duration;

pub(super) struct Keychain(pub Mutex<String>);

impl CredentialStore for Keychain {
    fn get(&self, _: &str) -> Result<String, CredentialError> {
        Err(CredentialError::Unavailable)
    }
    fn save(&self, _: &str, _: &str) -> Result<(), CredentialError> {
        Err(CredentialError::Unavailable)
    }
    fn remove(&self, _: &str) -> Result<(), CredentialError> {
        Err(CredentialError::Unavailable)
    }
    fn get_for(&self, _: &ProviderCredentialIdentity) -> Result<String, CredentialError> {
        Ok(self.0.lock().unwrap().clone())
    }
    fn save_for(&self, _: &ProviderCredentialIdentity, value: &str) -> Result<(), CredentialError> {
        value.clone_into(&mut self.0.lock().unwrap());
        Ok(())
    }
}

pub(super) struct Refresher;

impl TokenRefresher for Refresher {
    fn refresh(&self, refresh_token: &str) -> Result<TokenGrant, TokenFailure> {
        if refresh_token != "refresh-1" {
            return Err(TokenFailure::ReconnectRequired);
        }
        Ok(TokenGrant {
            access_token: "fresh".into(),
            expires_in: Duration::from_secs(3600),
            refresh_token: Some("refresh-2".into()),
        })
    }
}

pub(super) type Answer = (u16, Value);

pub(super) type Handler = dyn Fn(&str, &str, &Value, &str) -> Answer + Send + Sync;

pub(super) struct Graph {
    pub(super) base: String,
    pub(super) log: Arc<Mutex<Vec<String>>>,
}

impl Graph {
    pub(super) fn start(handler: Box<Handler>) -> Self {
        let server = Server::http("127.0.0.1:0").unwrap();
        let base = format!("http://{}/v1.0/", server.server_addr());
        let log = Arc::new(Mutex::new(Vec::new()));
        let (seen, origin) = (log.clone(), base.clone());
        thread::spawn(move || {
            for mut request in server.incoming_requests() {
                let prefers: Vec<_> = request
                    .headers()
                    .iter()
                    .filter(|header| header.field.equiv("Prefer"))
                    .map(|header| header.value.as_str().to_owned())
                    .collect();
                assert!(
                    prefers
                        .iter()
                        .any(|value| value == "IdType=\"ImmutableId\"")
                );
                let token = request
                    .headers()
                    .iter()
                    .find(|header| header.field.equiv("Authorization"))
                    .map(|header| {
                        header
                            .value
                            .as_str()
                            .trim_start_matches("Bearer ")
                            .to_owned()
                    })
                    .unwrap_or_default();
                let mut body = String::new();
                request.as_reader().read_to_string(&mut body).unwrap();
                let body = serde_json::from_str(&body).unwrap_or(Value::Null);
                let method = request.method().to_string();
                let path = request.url().trim_start_matches("/v1.0/").to_owned();
                seen.lock().unwrap().push(format!("{method} {path}"));
                let (status, value) = handler(&method, &path, &body, &token);
                let text = value.to_string().replace("BASE/", &origin);
                let mut response = Response::from_string(text).with_status_code(status);
                if status == 429 {
                    response
                        .add_header(tiny_http::Header::from_bytes("Retry-After", "120").unwrap());
                }
                let _ = request.respond(response);
            }
        });
        Self { base, log }
    }

    pub(super) fn calls(&self, prefix: &str) -> usize {
        let log = self.log.lock().unwrap();
        log.iter().filter(|call| call.starts_with(prefix)).count()
    }
}
