#[cfg(test)]
use api::MAX_RESPONSE_BYTES;
use api::provider_error;

mod api;
mod authentication;
mod discovery;
mod encoding;
mod mapping;
mod model;
mod mutation_codec;
mod mutations;
mod occurrences;
mod ownership;
mod provider;
mod reconciliation;
mod resolver;
mod sharing;
mod synchronization;
#[cfg(test)]
mod tests;

pub use api::{GoogleApi, GoogleApiError};
pub use model::{EventPage, GoogleEvent, GoogleEventDateTime};
pub use provider::GoogleProvider;
pub use resolver::GoogleProviderResolver;

pub(in crate::providers) use encoding::encode_event;
#[cfg(test)]
pub(crate) use encoding::encode_mutation;
pub(crate) use mapping::map_google_event;
pub(crate) use ownership::owns_created_event_payload;
use ownership::stable_event_id;
pub(in crate::providers) use ownership::{is_owned, mark_owned};
