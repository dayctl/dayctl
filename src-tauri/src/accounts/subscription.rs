use super::credentials::{CredentialStore, MacKeychain, read_failure};
use crate::providers::{
    CredentialPurpose, ProviderAccountIdentity, ProviderCredentialIdentity, ProviderError,
    ProviderErrorKind, SyncReason,
};

fn identity(account: &ProviderAccountIdentity) -> ProviderCredentialIdentity {
    ProviderCredentialIdentity {
        account_id: account.account_id.clone(),
        provider: account.provider,
        authority: account.authority.clone(),
        subject: account.subject.clone(),
        purpose: CredentialPurpose::SubscriptionAddress,
    }
}

fn unavailable() -> ProviderError {
    ProviderError::new(
        ProviderErrorKind::Authentication,
        SyncReason::CredentialRejected,
    )
}

pub(crate) fn secret(account: &ProviderAccountIdentity) -> Result<String, ProviderError> {
    MacKeychain
        .get_for(&identity(account))
        .map_err(read_failure)
}

pub(crate) fn save(account: &ProviderAccountIdentity, secret: &str) -> Result<(), ProviderError> {
    MacKeychain
        .save_for(&identity(account), secret)
        .map_err(|_| unavailable())
}

pub(crate) fn forget(account: &ProviderAccountIdentity) -> Result<(), ProviderError> {
    MacKeychain.remove_for(&identity(account)).map_err(|_| {
        ProviderError::new(
            ProviderErrorKind::Unavailable,
            SyncReason::CredentialRemovalFailed,
        )
    })
}
