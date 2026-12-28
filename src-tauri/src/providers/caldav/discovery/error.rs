use crate::providers::{ProviderError, ProviderErrorKind, SyncReason};

#[derive(Debug)]
pub enum DiscoveryError {
    Provider(ProviderError),
    Untrusted(String),
}

impl DiscoveryError {
    pub fn into_provider(self) -> ProviderError {
        match self {
            Self::Provider(error) => error,
            Self::Untrusted(_) => {
                ProviderError::new(ProviderErrorKind::Rejected, SyncReason::AccountMismatch)
            }
        }
    }
}

impl From<ProviderError> for DiscoveryError {
    fn from(error: ProviderError) -> Self {
        Self::Provider(error)
    }
}
