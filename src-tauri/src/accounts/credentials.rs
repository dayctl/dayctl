use std::sync::OnceLock;

use super::google::KEYCHAIN_SERVICE;
use crate::providers::{CredentialPurpose, ProviderCredentialIdentity, ProviderId};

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

const RELEASE_IDENTIFIER: &str = "app.yellowey.calendar";

static IDENTIFIER: OnceLock<String> = OnceLock::new();

pub(crate) fn set_application_identifier(identifier: &str) {
    let _ = IDENTIFIER.set(identifier.to_owned());
}

fn identifier() -> &'static str {
    IDENTIFIER.get().map_or(RELEASE_IDENTIFIER, String::as_str)
}

pub(crate) fn may_revoke_grants() -> bool {
    identifier() == RELEASE_IDENTIFIER
}

fn scoped(identifier: &str, service: &str) -> String {
    service.replacen(RELEASE_IDENTIFIER, identifier, 1)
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

fn keychain_key(identity: &ProviderCredentialIdentity) -> (String, String) {
    if legacy_google_identity(identity) {
        return (KEYCHAIN_SERVICE.to_owned(), identity.subject.clone());
    }
    let authority = identity.authority.as_deref().unwrap_or_default();
    let purpose = match identity.purpose {
        CredentialPurpose::OAuthRefreshToken => "oauth-refresh",
        CredentialPurpose::AppPassword => "app-password",
    };
    (
        format!(
            "app.yellowey.calendar:{}:{purpose}",
            identity.provider.as_str()
        ),
        format!("{}\n{authority}\n{}", identity.account_id, identity.subject),
    )
}

#[cfg(test)]
mod tests {
    use super::{KEYCHAIN_SERVICE, keychain_key, scoped};
    use crate::providers::{CredentialPurpose, ProviderCredentialIdentity, ProviderId};

    #[test]
    fn only_the_released_identifier_uses_the_released_service() {
        assert_eq!(
            scoped("app.yellowey.calendar", KEYCHAIN_SERVICE),
            KEYCHAIN_SERVICE
        );
        assert_eq!(
            scoped("app.yellowey.calendar.test", KEYCHAIN_SERVICE),
            "app.yellowey.calendar.test:google"
        );
    }

    #[test]
    fn existing_google_identity_is_stable_and_provider_authority_scopes_other_credentials() {
        let google = ProviderCredentialIdentity {
            account_id: String::new(),
            provider: ProviderId::Google,
            authority: None,
            subject: "same-subject".into(),
            purpose: CredentialPurpose::OAuthRefreshToken,
        };
        assert_eq!(
            keychain_key(&google),
            (KEYCHAIN_SERVICE.to_owned(), "same-subject".to_owned())
        );
        let server_one = ProviderCredentialIdentity {
            account_id: "account-one".into(),
            provider: ProviderId::Caldav,
            authority: Some("https://one.example".into()),
            subject: "same-subject".into(),
            purpose: CredentialPurpose::AppPassword,
        };
        let server_two = ProviderCredentialIdentity {
            authority: Some("https://two.example".into()),
            ..server_one.clone()
        };
        assert_ne!(keychain_key(&server_one), keychain_key(&server_two));
        assert_ne!(keychain_key(&google), keychain_key(&server_one));
        let other_account = ProviderCredentialIdentity {
            account_id: "account-two".into(),
            ..server_one.clone()
        };
        assert_ne!(keychain_key(&server_one), keychain_key(&other_account));
    }
}
