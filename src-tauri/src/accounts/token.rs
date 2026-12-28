mod client;
use client::OAuthRefreshClient;

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use super::credentials::{CredentialError, CredentialStore, MacKeychain};
use crate::providers::{CredentialPurpose, ProviderCredentialIdentity, ProviderId};

const GOOGLE_TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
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

pub(crate) struct TokenManager {
    credentials: Arc<dyn CredentialStore>,
    refresher: Arc<dyn TokenRefresher>,
    accounts: Mutex<HashMap<ProviderCredentialIdentity, Arc<Mutex<Option<CachedToken>>>>>,
}

impl TokenManager {
    pub fn google() -> Result<Self, TokenFailure> {
        let client_id = option_env!("GOOGLE_OAUTH_CLIENT_ID")
            .filter(|value| !value.trim().is_empty())
            .ok_or(TokenFailure::TemporarilyUnavailable)?;
        let client_secret =
            option_env!("GOOGLE_OAUTH_CLIENT_SECRET").filter(|value| !value.trim().is_empty());
        let client = OAuthRefreshClient::new(client_id, client_secret, GOOGLE_TOKEN_URL)?;
        Ok(Self::new(Arc::new(MacKeychain), Arc::new(client)))
    }

    pub fn microsoft() -> Result<Self, TokenFailure> {
        let client_id =
            super::microsoft::client_id().ok_or(TokenFailure::TemporarilyUnavailable)?;
        let client = OAuthRefreshClient::new(client_id, None, super::microsoft::TOKEN_URL)?;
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

#[cfg(test)]
mod tests;
