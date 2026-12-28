use super::OutlookProvider;
use crate::accounts::token::TokenFailure;
use crate::providers::{
    CredentialPurpose, ProviderAccountIdentity, ProviderCredential, ProviderCredentialIdentity,
    ProviderError, ProviderErrorKind, ProviderId, SyncReason,
};
use std::time::Duration;

pub fn identity(account_id: &str, subject: &str) -> ProviderCredentialIdentity {
    ProviderCredentialIdentity {
        account_id: account_id.to_owned(),
        provider: ProviderId::Outlook,
        authority: None,
        subject: subject.to_owned(),
        purpose: CredentialPurpose::OAuthRefreshToken,
    }
}

pub(super) fn token_failure(failure: TokenFailure) -> ProviderError {
    match failure {
        TokenFailure::ReconnectRequired => ProviderError::new(
            ProviderErrorKind::Authentication,
            SyncReason::CredentialRejected,
        ),
        TokenFailure::TemporarilyUnavailable => ProviderError {
            retry_after: Some(Duration::from_secs(30)),
            ..ProviderError::new(
                ProviderErrorKind::TemporarilyUnavailable,
                SyncReason::NetworkError,
            )
        },
    }
}

impl OutlookProvider {
    pub(super) fn open_account(
        &self,
        account: &ProviderAccountIdentity,
        supplied: Option<&str>,
    ) -> Result<ProviderCredential, ProviderError> {
        let token = match (supplied, &self.tokens) {
            (Some(token), _) => token.to_owned(),
            (None, Some(tokens)) => tokens
                .access_token_for(&identity(&account.account_id, &account.subject))
                .map_err(token_failure)?,
            (None, None) => {
                return Err(ProviderError::new(
                    ProviderErrorKind::Unavailable,
                    SyncReason::Unavailable,
                ));
            }
        };
        Ok(ProviderCredential::new(
            &account.account_id,
            &account.subject,
            token,
        ))
    }
}
