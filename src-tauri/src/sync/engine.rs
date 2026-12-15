use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use crate::database::Database;
use crate::providers::ProviderResolver;
#[cfg(not(target_os = "macos"))]
use crate::providers::{CalendarProvider, ProviderError, ProviderErrorKind};

mod accounts;
mod conflict_actions;
mod errors;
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
use reconciliation::applied;
use remote::provider_event_to_remote;

const MAX_PAGES: usize = 1000;
const UNAVAILABLE_BUILD: &str =
    "Google Calendar is not configured in this build. Changes are not being synchronized.";

pub struct SyncEngine {
    database: Arc<Database>,
    providers: Arc<dyn ProviderResolver>,
    account_locks: Mutex<HashMap<String, Arc<Mutex<()>>>>,
}

impl SyncEngine {
    pub fn new(database: Arc<Database>) -> Self {
        #[cfg(target_os = "macos")]
        let providers = Arc::new(
            crate::providers::google::GoogleProviderResolver::production()
                .expect("fixed Google API URL is valid"),
        );
        #[cfg(not(target_os = "macos"))]
        let providers = Arc::new(UnavailableProviderResolver);
        Self {
            database,
            providers,
            account_locks: Mutex::new(HashMap::new()),
        }
    }

    #[cfg(test)]
    fn with_resolver(database: Arc<Database>, providers: Arc<dyn ProviderResolver>) -> Self {
        Self {
            database,
            providers,
            account_locks: Mutex::new(HashMap::new()),
        }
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
        tokens: Arc<crate::accounts::token::GoogleTokenManager>,
    ) -> Self {
        let provider = crate::providers::google::GoogleProvider::with_api(api, Some(tokens));
        Self::with_resolver(
            database,
            Arc::new(crate::providers::google::GoogleProviderResolver::with_provider(provider)),
        )
    }
}

#[cfg(not(target_os = "macos"))]
struct UnavailableProviderResolver;

#[cfg(not(target_os = "macos"))]
impl ProviderResolver for UnavailableProviderResolver {
    fn resolve(
        &self,
        _identity: &crate::providers::ProviderAccountIdentity,
    ) -> std::result::Result<&dyn CalendarProvider, ProviderError> {
        Err(ProviderError {
            kind: ProviderErrorKind::Unavailable,
            retry_after: None,
        })
    }
}

#[cfg(test)]
mod tests;
