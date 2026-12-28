use super::super::api::Request;
use super::OutlookProvider;
use super::account::identity;
use super::account::token_failure;
use crate::providers::{ProviderCredential, ProviderError, ProviderErrorKind};
use serde_json::Value;

impl OutlookProvider {
    pub(super) fn send(
        &self,
        credential: &mut ProviderCredential,
        request: &Request<'_>,
    ) -> Result<Value, ProviderError> {
        match self.api.send(credential.secret(), request) {
            Err(error) if error.kind == ProviderErrorKind::Authentication => {
                let tokens = self.tokens.as_ref().ok_or(error)?;
                let identity = identity(credential.account_id(), credential.subject());
                tokens.invalidate_for(&identity);
                let token = tokens.access_token_for(&identity).map_err(token_failure)?;
                credential.set_secret(token);
                self.api.send(credential.secret(), request)
            }
            result => result,
        }
    }
}
