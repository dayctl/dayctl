use super::credentials::{CredentialStore, MacKeychain, read_failure};
use crate::providers::{
    CredentialPurpose, ProviderAccountIdentity, ProviderCredentialIdentity, ProviderError,
    ProviderErrorKind, ProviderId, SyncReason,
};

fn identity(account_id: &str, authority: &str, subject: &str) -> ProviderCredentialIdentity {
    ProviderCredentialIdentity {
        account_id: account_id.to_owned(),
        provider: ProviderId::Caldav,
        authority: Some(authority.to_owned()),
        subject: subject.to_owned(),
        purpose: CredentialPurpose::AppPassword,
    }
}

fn of(account: &ProviderAccountIdentity) -> ProviderCredentialIdentity {
    identity(
        &account.account_id,
        account.authority.as_deref().unwrap_or_default(),
        &account.subject,
    )
}

fn unavailable() -> ProviderError {
    ProviderError::new(
        ProviderErrorKind::Authentication,
        SyncReason::CredentialRejected,
    )
}

pub(crate) fn password(account: &ProviderAccountIdentity) -> Result<String, ProviderError> {
    MacKeychain.get_for(&of(account)).map_err(read_failure)
}

pub(crate) fn save(
    account_id: &str,
    authority: &str,
    subject: &str,
    password: &str,
) -> Result<(), ProviderError> {
    MacKeychain
        .save_for(&identity(account_id, authority, subject), password)
        .map_err(|_| unavailable())
}

pub(crate) fn forget(account: &ProviderAccountIdentity) -> Result<(), ProviderError> {
    MacKeychain.remove_for(&of(account)).map_err(|_| {
        ProviderError::new(
            ProviderErrorKind::Unavailable,
            SyncReason::CredentialRemovalFailed,
        )
    })
}
