use super::{ProviderCredential, ProviderId};
use std::str::FromStr;

#[test]
fn provider_selection_is_typed_and_rejects_unknown_values() {
    assert_eq!(ProviderId::from_str("google"), Ok(ProviderId::Google));
    assert_eq!(ProviderId::from_str("caldav"), Ok(ProviderId::Caldav));
    for provider in ProviderId::ALL {
        assert_eq!(ProviderId::from_str(provider.as_str()), Ok(provider));
    }
    assert!(ProviderId::from_str("microsoft").is_err());
    assert_eq!(ProviderId::Google.as_str(), "google");
}

#[test]
fn credential_debug_output_is_redacted() {
    let credential = ProviderCredential::new("account", "subject", "secret-value".to_owned());
    assert!(!format!("{credential:?}").contains("secret-value"));
    assert_eq!(credential.secret(), "secret-value");
}
