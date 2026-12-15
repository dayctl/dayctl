use crate::providers::{
    CalendarProvider, ProviderAccountIdentity, ProviderError, ProviderErrorKind, ProviderId,
    ProviderResolver, SyncReason,
};

use super::{GoogleApiError, GoogleProvider};

pub struct GoogleProviderResolver {
    provider: GoogleProvider,
}

impl GoogleProviderResolver {
    pub fn production() -> Result<Self, GoogleApiError> {
        Ok(Self {
            provider: GoogleProvider::production()?,
        })
    }
    #[cfg(test)]
    pub(crate) fn with_provider(provider: GoogleProvider) -> Self {
        Self { provider }
    }
}
impl ProviderResolver for GoogleProviderResolver {
    fn resolve(
        &self,
        identity: &ProviderAccountIdentity,
    ) -> Result<&dyn CalendarProvider, ProviderError> {
        if identity.provider != ProviderId::Google
            || identity.authority.as_deref().unwrap_or_default() != ""
        {
            return Err(ProviderError::new(
                ProviderErrorKind::Unavailable,
                SyncReason::Unavailable,
            ));
        }
        Ok(&self.provider)
    }
}
