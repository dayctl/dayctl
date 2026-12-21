use std::time::Duration;

use crate::accounts::token::{GoogleTokenManager, TokenFailure};
use crate::providers::{
    ProviderAccountIdentity, ProviderCredential, ProviderError, ProviderErrorKind, SyncReason,
};

use super::{GoogleApi, GoogleApiError, GoogleProvider, provider_error};

impl GoogleProvider {
    pub fn production() -> Result<Self, GoogleApiError> {
        let tokens = GoogleTokenManager::from_keychain()
            .ok()
            .map(std::sync::Arc::new);
        Ok(Self {
            api: GoogleApi::new()?,
            configured: tokens.is_some(),
            tokens,
        })
    }
    #[cfg(test)]
    pub(crate) fn with_api(
        api: GoogleApi,
        tokens: Option<std::sync::Arc<GoogleTokenManager>>,
    ) -> Self {
        Self {
            api,
            configured: true,
            tokens,
        }
    }
    #[cfg(test)]
    pub(crate) fn unconfigured() -> Self {
        Self {
            api: GoogleApi::new().expect("fixed Google API URL is valid"),
            configured: false,
            tokens: None,
        }
    }
    pub(in crate::providers) fn request<T>(
        &self,
        credential: &mut ProviderCredential,
        mut call: impl FnMut(&str) -> Result<T, GoogleApiError>,
    ) -> Result<T, ProviderError> {
        if credential.account_id().is_empty() || credential.subject().is_empty() {
            return Err(ProviderError::new(
                ProviderErrorKind::Account,
                SyncReason::AccountMismatch,
            ));
        }
        match call(credential.secret()) {
            Err(error) if error.status == Some(401) => {
                let Some(tokens) = &self.tokens else {
                    return Err(provider_error(error));
                };
                tokens.invalidate(credential.subject());
                match tokens.access_token(credential.subject()) {
                    Ok(token) => {
                        credential.set_secret(token);
                        call(credential.secret()).map_err(provider_error)
                    }
                    Err(TokenFailure::ReconnectRequired) => Err(ProviderError::new(
                        ProviderErrorKind::Authentication,
                        SyncReason::CredentialRejected,
                    )),
                    Err(TokenFailure::TemporarilyUnavailable) => Err(ProviderError {
                        retry_after: Some(Duration::from_secs(30)),
                        ..ProviderError::new(
                            ProviderErrorKind::TemporarilyUnavailable,
                            SyncReason::NetworkError,
                        )
                    }),
                }
            }
            result => result.map_err(provider_error),
        }
    }
    pub(super) fn authenticate_provider(
        &self,
        account: &ProviderAccountIdentity,
        supplied: Option<&str>,
    ) -> Result<ProviderCredential, ProviderError> {
        let token = if let Some(token) = supplied {
            token.to_owned()
        } else {
            self.tokens
                .as_ref()
                .ok_or(ProviderError::new(
                    ProviderErrorKind::Unavailable,
                    SyncReason::Unavailable,
                ))?
                .access_token(&account.subject)
                .map_err(|failure| match failure {
                    TokenFailure::ReconnectRequired => ProviderError::new(
                        ProviderErrorKind::Authentication,
                        SyncReason::CredentialRejected,
                    ),
                    TokenFailure::TemporarilyUnavailable => ProviderError::new(
                        ProviderErrorKind::TemporarilyUnavailable,
                        SyncReason::NetworkError,
                    ),
                })?
        };
        Ok(ProviderCredential::new(
            &account.account_id,
            &account.subject,
            token,
        ))
    }
    pub(super) fn invalidate_credentials(&self, identity: &ProviderAccountIdentity) {
        if let Some(tokens) = &self.tokens {
            tokens.invalidate(&identity.subject);
        }
    }
    pub(super) fn disconnect(
        &self,
        identity: &ProviderAccountIdentity,
    ) -> Result<bool, ProviderError> {
        let revoked =
            crate::accounts::google::revoke_refresh_token(&identity.subject).map_err(|_| {
                ProviderError::new(ProviderErrorKind::Unavailable, SyncReason::Unavailable)
            })?;
        let started = std::time::Instant::now();
        let removed = crate::accounts::google::remove_refresh_token(&identity.subject);
        crate::accounts::disconnect_diagnostics::stage(
            "keychain_removal",
            started,
            if removed.is_ok() { "ok" } else { "failed" },
        );
        removed.map_err(|_| {
            ProviderError::new(
                ProviderErrorKind::Unavailable,
                SyncReason::CredentialRemovalFailed,
            )
        })?;
        self.invalidate_credentials(identity);
        Ok(revoked)
    }
}
