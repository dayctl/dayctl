use crate::providers::{ProviderCredential, ProviderError, ProviderEvent};

use super::GoogleProvider;
use super::mapping::map_google_event;

impl GoogleProvider {
    pub(super) fn find_occurrence(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        series_id: &str,
        original: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        let wanted = crate::providers::google_split::Boundary::parse(original);
        let found = self.request(credential, |token| {
            let session = crate::providers::google_split::Session {
                api: &self.api,
                token,
                calendar_id,
            };
            let wanted = match &wanted {
                Ok(wanted) => wanted.key(),
                Err(_) => return Err(crate::providers::google_split::unsupported()),
            };
            Ok(session.instances(series_id)?.into_iter().find(|instance| {
                crate::providers::google_split::original(instance)
                    .is_ok_and(|start| start.key() == wanted)
            }))
        })?;
        found
            .map(|event| map_google_event(event, false))
            .transpose()
    }
}
