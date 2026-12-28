use std::sync::OnceLock;

use super::google::KEYCHAIN_SERVICE;
use crate::environment::{self, PRODUCTION_IDENTIFIER};
use crate::providers::{
    CredentialPurpose, ProviderAccountIdentity, ProviderCredentialIdentity, ProviderError,
    ProviderErrorKind, ProviderId, SyncReason,
};

pub(crate) trait CredentialStore: Send + Sync {
    fn get(&self, subject: &str) -> Result<String, CredentialError>;
    fn save(&self, subject: &str, token: &str) -> Result<(), CredentialError>;
    fn remove(&self, subject: &str) -> Result<(), CredentialError>;
    fn get_for(&self, identity: &ProviderCredentialIdentity) -> Result<String, CredentialError> {
        if legacy_google_identity(identity) {
            self.get(&identity.subject)
        } else {
            Err(CredentialError::Unavailable)
        }
    }
    fn save_for(
        &self,
        identity: &ProviderCredentialIdentity,
        value: &str,
    ) -> Result<(), CredentialError> {
        if legacy_google_identity(identity) {
            self.save(&identity.subject, value)
        } else {
            Err(CredentialError::Unavailable)
        }
    }
    fn remove_for(&self, identity: &ProviderCredentialIdentity) -> Result<(), CredentialError> {
        if legacy_google_identity(identity) {
            self.remove(&identity.subject)
        } else {
            Err(CredentialError::Unavailable)
        }
    }
}

fn legacy_google_identity(identity: &ProviderCredentialIdentity) -> bool {
    identity.provider == ProviderId::Google
        && identity.authority.is_none()
        && identity.purpose == CredentialPurpose::OAuthRefreshToken
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum CredentialError {
    Missing,
    Unavailable,
}

pub(super) fn read_failure(error: CredentialError) -> ProviderError {
    match error {
        CredentialError::Missing => ProviderError::new(
            ProviderErrorKind::Authentication,
            SyncReason::CredentialRejected,
        ),
        CredentialError::Unavailable => ProviderError::new(
            ProviderErrorKind::TemporarilyUnavailable,
            SyncReason::Unavailable,
        ),
    }
}

static IDENTIFIER: OnceLock<String> = OnceLock::new();

pub(crate) fn set_application_identifier(identifier: &str) {
    let mut identifier = identifier.to_owned();
    environment::isolate(&mut identifier);
    let _ = IDENTIFIER.set(identifier);
}

fn identifier() -> &'static str {
    IDENTIFIER
        .get()
        .map_or_else(environment::default_identifier, String::as_str)
}

pub(crate) fn may_revoke_grants() -> bool {
    identifier() == PRODUCTION_IDENTIFIER
}

fn scoped(identifier: &str, service: &str) -> String {
    service.replacen(PRODUCTION_IDENTIFIER, identifier, 1)
}

pub(super) struct MacKeychain;

impl CredentialStore for MacKeychain {
    fn get(&self, subject: &str) -> Result<String, CredentialError> {
        security_framework::passwords::get_generic_password(
            &scoped(identifier(), KEYCHAIN_SERVICE),
            subject,
        )
        .map_err(|error| {
            if error.code() == -25300 {
                CredentialError::Missing
            } else {
                CredentialError::Unavailable
            }
        })
        .and_then(|value| String::from_utf8(value).map_err(|_| CredentialError::Unavailable))
    }

    fn save(&self, subject: &str, token: &str) -> Result<(), CredentialError> {
        security_framework::passwords::set_generic_password(
            &scoped(identifier(), KEYCHAIN_SERVICE),
            subject,
            token.as_bytes(),
        )
        .map_err(|_| CredentialError::Unavailable)
    }

    fn remove(&self, subject: &str) -> Result<(), CredentialError> {
        let service = scoped(identifier(), KEYCHAIN_SERVICE);
        match security_framework::passwords::delete_generic_password(&service, subject) {
            Ok(()) => Ok(()),
            Err(error) if error.code() == -25300 => Ok(()),
            Err(_) => Err(CredentialError::Unavailable),
        }
    }

    fn get_for(&self, identity: &ProviderCredentialIdentity) -> Result<String, CredentialError> {
        let (service, account) = keychain_key(identity);
        let service = scoped(identifier(), &service);
        security_framework::passwords::get_generic_password(&service, &account)
            .map_err(|error| {
                if error.code() == -25300 {
                    CredentialError::Missing
                } else {
                    CredentialError::Unavailable
                }
            })
            .and_then(|value| String::from_utf8(value).map_err(|_| CredentialError::Unavailable))
    }

    fn save_for(
        &self,
        identity: &ProviderCredentialIdentity,
        value: &str,
    ) -> Result<(), CredentialError> {
        let (service, account) = keychain_key(identity);
        let service = scoped(identifier(), &service);
        security_framework::passwords::set_generic_password(&service, &account, value.as_bytes())
            .map_err(|_| CredentialError::Unavailable)
    }

    fn remove_for(&self, identity: &ProviderCredentialIdentity) -> Result<(), CredentialError> {
        let (service, account) = keychain_key(identity);
        let service = scoped(identifier(), &service);
        match security_framework::passwords::delete_generic_password(&service, &account) {
            Ok(()) => Ok(()),
            Err(error) if error.code() == -25300 => Ok(()),
            Err(_) => Err(CredentialError::Unavailable),
        }
    }
}

pub(crate) fn remove_all(account: &ProviderAccountIdentity) -> Result<(), CredentialError> {
    for purpose in [
        CredentialPurpose::OAuthRefreshToken,
        CredentialPurpose::AppPassword,
        CredentialPurpose::SubscriptionAddress,
    ] {
        MacKeychain.remove_for(&ProviderCredentialIdentity {
            account_id: account.account_id.clone(),
            provider: account.provider,
            authority: account.authority.clone(),
            subject: account.subject.clone(),
            purpose,
        })?;
    }
    Ok(())
}

fn keychain_key(identity: &ProviderCredentialIdentity) -> (String, String) {
    if legacy_google_identity(identity) {
        return (KEYCHAIN_SERVICE.to_owned(), identity.subject.clone());
    }
    let authority = identity.authority.as_deref().unwrap_or_default();
    let purpose = match identity.purpose {
        CredentialPurpose::OAuthRefreshToken => "oauth-refresh",
        CredentialPurpose::AppPassword => "app-password",
        CredentialPurpose::SubscriptionAddress => "subscription-address",
    };
    (
        format!(
            "app.dayctl.calendar:{}:{purpose}",
            identity.provider.as_str()
        ),
        format!("{}\n{authority}\n{}", identity.account_id, identity.subject),
    )
}

#[cfg(test)]
mod tests;
