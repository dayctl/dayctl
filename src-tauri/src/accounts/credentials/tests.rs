use super::{CredentialError, KEYCHAIN_SERVICE, keychain_key, read_failure, scoped};
use crate::providers::{
    CredentialPurpose, ProviderCredentialIdentity, ProviderErrorKind, ProviderId,
};

#[test]
fn only_the_released_identifier_uses_the_released_service() {
    assert_eq!(
        scoped("app.dayctl.calendar", KEYCHAIN_SERVICE),
        KEYCHAIN_SERVICE
    );
    assert_eq!(
        scoped("app.dayctl.calendar.test", KEYCHAIN_SERVICE),
        "app.dayctl.calendar.test:google"
    );
}

#[test]
fn a_development_build_never_names_the_released_keychain_service() {
    super::set_application_identifier("app.dayctl.calendar");
    assert_ne!(super::identifier(), "app.dayctl.calendar");
    assert!(!super::may_revoke_grants());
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

#[test]
fn a_locked_keychain_is_retried_and_only_a_missing_secret_asks_to_reconnect() {
    let locked = read_failure(CredentialError::Unavailable);
    assert_eq!(locked.kind, ProviderErrorKind::TemporarilyUnavailable);
    assert!(locked.retryable());
    let missing = read_failure(CredentialError::Missing);
    assert_eq!(missing.kind, ProviderErrorKind::Authentication);
}
