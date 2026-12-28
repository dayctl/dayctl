use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Instant;

use crate::database::Database;
use crate::providers::caldav::CalDavProvider;
use crate::providers::ics::IcsProvider;
use crate::providers::{
    CalendarProvider, ProviderAccountIdentity, ProviderError, ProviderId, ProviderResolver,
};

mod accounts;
mod conflict_actions;
mod disconnect;
mod errors;
mod invitations;
mod model;
mod occurrences;
mod orchestration;
mod outbox;
mod pull;
mod reconciliation;
mod remote;
mod status;

#[cfg(test)]
pub(super) use conflict_actions::remote_matches;
use errors::{provider_error, pull_failure};
pub(crate) use model::empty_report;
pub use model::{ConflictResolutionResult, SyncOutcome, SyncReport, SyncStatus};
use reconciliation::{applied, rebase};
use remote::provider_event_to_remote;

const MAX_PAGES: usize = 1000;

fn unavailable_build(provider: ProviderId) -> String {
    format!(
        "{} is not configured in this build. Changes are not being synchronized.",
        provider.label()
    )
}

pub struct SyncEngine {
    database: Arc<Database>,
    providers: Arc<dyn ProviderResolver>,
    account_locks: Mutex<HashMap<String, Arc<Mutex<()>>>>,
    metadata_refresh: Option<Mutex<HashMap<String, Instant>>>,
}

impl SyncEngine {
    pub fn new(database: Arc<Database>) -> Self {
        let providers = Arc::new(Providers {
            #[cfg(target_os = "macos")]
            google: crate::providers::google::GoogleProviderResolver::production()
                .expect("fixed Google API URL is valid"),
            caldav: CalDavProvider::default(),
            ics: IcsProvider::default(),
            #[cfg(target_os = "macos")]
            outlook: crate::providers::outlook::OutlookProvider::production()
                .expect("fixed Microsoft Graph URL is valid"),
        });
        Self {
            database,
            providers,
            account_locks: Mutex::new(HashMap::new()),
            metadata_refresh: Some(Mutex::new(HashMap::new())),
        }
    }

    #[cfg(test)]
    fn with_resolver(database: Arc<Database>, providers: Arc<dyn ProviderResolver>) -> Self {
        Self {
            database,
            providers,
            account_locks: Mutex::new(HashMap::new()),
            metadata_refresh: None,
        }
    }

    #[cfg(test)]
    pub(super) fn with_metadata_refresh(mut self) -> Self {
        self.metadata_refresh = Some(Mutex::new(HashMap::new()));
        self
    }

    #[cfg(test)]
    pub(super) fn with_api(
        database: Arc<Database>,
        api: crate::providers::google::GoogleApi,
    ) -> Self {
        let provider = crate::providers::google::GoogleProvider::with_api(api, None);
        Self::with_resolver(
            database,
            Arc::new(crate::providers::google::GoogleProviderResolver::with_provider(provider)),
        )
    }

    #[cfg(test)]
    pub(super) fn with_api_and_tokens(
        database: Arc<Database>,
        api: crate::providers::google::GoogleApi,
        tokens: Arc<crate::accounts::token::TokenManager>,
    ) -> Self {
        let provider = crate::providers::google::GoogleProvider::with_api(api, Some(tokens));
        Self::with_resolver(
            database,
            Arc::new(crate::providers::google::GoogleProviderResolver::with_provider(provider)),
        )
    }
}

#[cfg(not(target_os = "macos"))]
fn unsupported_provider() -> ProviderError {
    ProviderError::new(
        crate::providers::ProviderErrorKind::Unavailable,
        crate::providers::SyncReason::Unavailable,
    )
}

struct Providers {
    #[cfg(target_os = "macos")]
    google: crate::providers::google::GoogleProviderResolver,
    caldav: CalDavProvider,
    ics: IcsProvider,
    #[cfg(target_os = "macos")]
    outlook: crate::providers::outlook::OutlookProvider,
}

impl ProviderResolver for Providers {
    fn resolve(
        &self,
        identity: &ProviderAccountIdentity,
    ) -> std::result::Result<&dyn CalendarProvider, ProviderError> {
        match identity.provider {
            ProviderId::Caldav => Ok(&self.caldav),
            #[cfg(target_os = "macos")]
            ProviderId::Google => self.google.resolve(identity),
            #[cfg(not(target_os = "macos"))]
            ProviderId::Google => Err(unsupported_provider()),
            ProviderId::Ics => Ok(&self.ics),
            #[cfg(target_os = "macos")]
            ProviderId::Outlook => Ok(&self.outlook),
            #[cfg(not(target_os = "macos"))]
            ProviderId::Outlook => Err(unsupported_provider()),
        }
    }
}

#[cfg(test)]
mod tests;
