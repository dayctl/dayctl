mod diagnostics;
mod domain;
mod mutation;

pub use diagnostics::{ProviderError, SyncReason, log_failure};
pub use domain::{
    AccessChange, AccessRule, CalendarProvider, CredentialPurpose, GrantedRole, InvitationReply,
    InvitationResponse, ProviderAccountIdentity, ProviderAvailability, ProviderCalendar,
    ProviderCapabilities, ProviderCredential, ProviderCredentialIdentity, ProviderErrorKind,
    ProviderEvent, ProviderId, ProviderInfo, ProviderResolver, SyncCursor, SyncPage,
    UnknownProvider,
};
pub use mutation::{
    DecodedMutation, EventChange, EventField, NewRecurrence, SeriesChange, SeriesOperation,
    SeriesScope, StoredMutation, StoredMutationV1,
};

pub mod caldav;
#[cfg(target_os = "macos")]
pub mod google;
#[cfg(target_os = "macos")]
mod google_series;
#[cfg(target_os = "macos")]
mod google_split;
pub mod icalendar;
pub mod ics;
#[cfg(target_os = "macos")]
pub mod outlook;
pub(crate) mod windows_zones;
