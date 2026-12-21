mod authorization;
mod callback;
mod disconnect;

pub(crate) use authorization::authorize;
pub use disconnect::{remove_refresh_token, revoke_refresh_token};

pub(super) const KEYCHAIN_SERVICE: &str = "app.dayctl.calendar:google";

pub fn save_refresh_token(subject: &str, token: Option<&str>) -> Result<(), &'static str> {
    use super::credentials::{CredentialError, CredentialStore, MacKeychain};
    let identity = refresh_credential_identity(subject);

    let Some(token) = token else {
        if MacKeychain.get_for(&identity).is_err() {
            return Err(
                "Google did not provide a refresh credential. Reconnect and approve offline access.",
            );
        }
        return Ok(());
    };
    MacKeychain
        .save_for(&identity, token)
        .map_err(|error| match error {
            CredentialError::Missing | CredentialError::Unavailable => {
                "Unable to store Google credential in macOS Keychain."
            }
        })
}

pub(super) fn refresh_credential_identity(
    subject: &str,
) -> crate::providers::ProviderCredentialIdentity {
    crate::providers::ProviderCredentialIdentity {
        account_id: String::new(),
        provider: crate::providers::ProviderId::Google,
        authority: None,
        subject: subject.to_owned(),
        purpose: crate::providers::CredentialPurpose::OAuthRefreshToken,
    }
}
#[cfg(test)]
mod tests {
    use super::authorization::verify_expected_subject;

    #[test]
    fn reconnect_identity_mismatch_is_rejected_before_credentials_are_saved() {
        assert!(verify_expected_subject(Some("account-a"), "account-a").is_ok());
        assert!(verify_expected_subject(Some("account-a"), "account-b").is_err());
        assert!(verify_expected_subject(None, "account-b").is_ok());
    }
}
