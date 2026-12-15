use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use oauth2::basic::BasicClient;
use oauth2::reqwest::blocking::ClientBuilder;
use oauth2::{AuthType, AuthUrl, ClientId, ClientSecret, RefreshToken, TokenResponse, TokenUrl};

use super::credentials::{CredentialError, CredentialStore, MacKeychain};
use crate::providers::{CredentialPurpose, ProviderCredentialIdentity, ProviderId};

const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const EARLY_REFRESH: Duration = Duration::from_secs(60);

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum TokenFailure {
    ReconnectRequired,
    TemporarilyUnavailable,
}

pub(crate) struct TokenGrant {
    pub access_token: String,
    pub expires_in: Duration,
    pub refresh_token: Option<String>,
}

pub(crate) trait TokenRefresher: Send + Sync {
    fn refresh(&self, refresh_token: &str) -> Result<TokenGrant, TokenFailure>;
}

struct CachedToken {
    access_token: String,
    expires_at: Instant,
}

pub(crate) struct GoogleTokenManager {
    credentials: Arc<dyn CredentialStore>,
    refresher: Arc<dyn TokenRefresher>,
    accounts: Mutex<HashMap<ProviderCredentialIdentity, Arc<Mutex<Option<CachedToken>>>>>,
}

impl GoogleTokenManager {
    pub fn from_keychain() -> Result<Self, TokenFailure> {
        let client_id = option_env!("GOOGLE_OAUTH_CLIENT_ID")
            .filter(|value| !value.trim().is_empty())
            .ok_or(TokenFailure::TemporarilyUnavailable)?;
        let client_secret =
            option_env!("GOOGLE_OAUTH_CLIENT_SECRET").filter(|value| !value.trim().is_empty());
        let client = OAuthRefreshClient::new(client_id, client_secret)?;
        Ok(Self::new(Arc::new(MacKeychain), Arc::new(client)))
    }

    pub(crate) fn new(
        credentials: Arc<dyn CredentialStore>,
        refresher: Arc<dyn TokenRefresher>,
    ) -> Self {
        Self {
            credentials,
            refresher,
            accounts: Mutex::new(HashMap::new()),
        }
    }

    pub fn access_token(&self, subject: &str) -> Result<String, TokenFailure> {
        self.access_token_for(&ProviderCredentialIdentity {
            account_id: String::new(),
            provider: ProviderId::Google,
            authority: None,
            subject: subject.to_owned(),
            purpose: CredentialPurpose::OAuthRefreshToken,
        })
    }

    pub(crate) fn access_token_for(
        &self,
        identity: &ProviderCredentialIdentity,
    ) -> Result<String, TokenFailure> {
        if identity.subject.is_empty() || identity.subject.len() > 255 {
            return Err(TokenFailure::TemporarilyUnavailable);
        }
        let account_lock = {
            let mut accounts = self
                .accounts
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            Arc::clone(accounts.entry(identity.clone()).or_default())
        };
        let mut cached = account_lock
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        if cached
            .as_ref()
            .is_some_and(|token| token.expires_at > Instant::now() + EARLY_REFRESH)
        {
            return Ok(cached.as_ref().unwrap().access_token.clone());
        }

        let refresh_token = self
            .credentials
            .get_for(identity)
            .map_err(|error| match error {
                CredentialError::Missing => TokenFailure::ReconnectRequired,
                CredentialError::Unavailable => TokenFailure::TemporarilyUnavailable,
            })?;
        let grant = self.refresher.refresh(&refresh_token)?;
        if let Some(replacement) = grant.refresh_token.as_deref() {
            self.credentials
                .save_for(identity, replacement)
                .map_err(|_| TokenFailure::TemporarilyUnavailable)?;
        }
        let expiration = grant.expires_in.max(Duration::from_secs(1));
        let access_token = grant.access_token;
        *cached = Some(CachedToken {
            access_token: access_token.clone(),
            expires_at: Instant::now() + expiration,
        });
        Ok(access_token)
    }

    pub fn invalidate(&self, subject: &str) {
        self.invalidate_for(&ProviderCredentialIdentity {
            account_id: String::new(),
            provider: ProviderId::Google,
            authority: None,
            subject: subject.to_owned(),
            purpose: CredentialPurpose::OAuthRefreshToken,
        });
    }

    pub(crate) fn invalidate_for(&self, identity: &ProviderCredentialIdentity) {
        let account_lock = self
            .accounts
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .get(identity)
            .cloned();
        if let Some(account_lock) = account_lock {
            *account_lock
                .lock()
                .unwrap_or_else(|error| error.into_inner()) = None;
        }
    }
}

struct OAuthRefreshClient {
    client_id: String,
    client_secret: Option<String>,
    http: oauth2::reqwest::blocking::Client,
}

impl OAuthRefreshClient {
    fn new(client_id: &str, client_secret: Option<&str>) -> Result<Self, TokenFailure> {
        AuthUrl::new("https://accounts.google.com/o/oauth2/v2/auth".to_owned())
            .map_err(|_| TokenFailure::TemporarilyUnavailable)?;
        TokenUrl::new(TOKEN_URL.to_owned()).map_err(|_| TokenFailure::TemporarilyUnavailable)?;
        let http = ClientBuilder::new()
            .https_only(true)
            .redirect(oauth2::reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(20))
            .build()
            .map_err(|_| TokenFailure::TemporarilyUnavailable)?;
        Ok(Self {
            client_id: client_id.to_owned(),
            client_secret: client_secret.map(str::to_owned),
            http,
        })
    }
}

fn refresh_failure(code: &str) -> TokenFailure {
    match code {
        "invalid_grant" | "invalid_client" | "unauthorized_client" | "invalid_request" => {
            TokenFailure::ReconnectRequired
        }
        _ => TokenFailure::TemporarilyUnavailable,
    }
}

impl TokenRefresher for OAuthRefreshClient {
    fn refresh(&self, refresh_token: &str) -> Result<TokenGrant, TokenFailure> {
        let mut client = BasicClient::new(ClientId::new(self.client_id.clone()))
            .set_auth_type(AuthType::RequestBody)
            .set_auth_uri(
                AuthUrl::new("https://accounts.google.com/o/oauth2/v2/auth".to_owned())
                    .map_err(|_| TokenFailure::TemporarilyUnavailable)?,
            )
            .set_token_uri(
                TokenUrl::new(TOKEN_URL.to_owned())
                    .map_err(|_| TokenFailure::TemporarilyUnavailable)?,
            );
        if let Some(secret) = &self.client_secret {
            client = client.set_client_secret(ClientSecret::new(secret.clone()));
        }
        let token = client
            .exchange_refresh_token(&RefreshToken::new(refresh_token.to_owned()))
            .request(&self.http)
            .map_err(|error| match error {
                oauth2::RequestTokenError::ServerResponse(response) => {
                    refresh_failure(response.error().as_ref())
                }
                _ => TokenFailure::TemporarilyUnavailable,
            })?;
        Ok(TokenGrant {
            access_token: token.access_token().secret().clone(),
            expires_in: token.expires_in().unwrap_or(Duration::from_secs(3600)),
            refresh_token: token.refresh_token().map(|value| value.secret().clone()),
        })
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::thread;

    use super::{GoogleTokenManager, TokenFailure, TokenGrant, TokenRefresher, refresh_failure};
    use crate::accounts::credentials::{CredentialError, CredentialStore};
    use std::time::Duration;

    struct FakeCredentials(Mutex<String>);
    use std::sync::Mutex;

    impl CredentialStore for FakeCredentials {
        fn get(&self, _: &str) -> Result<String, CredentialError> {
            Ok(self.0.lock().unwrap().clone())
        }
        fn save(&self, _: &str, token: &str) -> Result<(), CredentialError> {
            *self.0.lock().unwrap() = token.to_owned();
            Ok(())
        }
        fn remove(&self, _: &str) -> Result<(), CredentialError> {
            Ok(())
        }
    }

    struct FakeRefresher(AtomicUsize);
    impl TokenRefresher for FakeRefresher {
        fn refresh(&self, _: &str) -> Result<TokenGrant, TokenFailure> {
            self.0.fetch_add(1, Ordering::SeqCst);
            thread::sleep(Duration::from_millis(20));
            Ok(TokenGrant {
                access_token: "access".to_owned(),
                expires_in: Duration::from_secs(3600),
                refresh_token: Some("rotated".to_owned()),
            })
        }
    }

    #[test]
    fn concurrent_requests_share_one_refresh_and_persist_rotation() {
        let credentials = std::sync::Arc::new(FakeCredentials(Mutex::new("refresh".to_owned())));
        let refresher = std::sync::Arc::new(FakeRefresher(AtomicUsize::new(0)));
        let manager = std::sync::Arc::new(GoogleTokenManager::new(
            credentials.clone(),
            refresher.clone(),
        ));
        let threads: Vec<_> = (0..8)
            .map(|_| {
                let manager = manager.clone();
                thread::spawn(move || manager.access_token("subject").unwrap())
            })
            .collect();
        assert!(
            threads
                .into_iter()
                .all(|thread| thread.join().unwrap() == "access")
        );
        assert_eq!(refresher.0.load(Ordering::SeqCst), 1);
        assert_eq!(*credentials.0.lock().unwrap(), "rotated");
    }

    #[test]
    fn a_rejected_credential_asks_for_reconnection_but_an_outage_does_not() {
        for code in [
            "invalid_grant",
            "invalid_client",
            "unauthorized_client",
            "invalid_request",
        ] {
            assert_eq!(
                refresh_failure(code),
                TokenFailure::ReconnectRequired,
                "{code}"
            );
        }
        for code in ["server_error", "temporarily_unavailable"] {
            assert_eq!(
                refresh_failure(code),
                TokenFailure::TemporarilyUnavailable,
                "{code}"
            );
        }
    }
}
