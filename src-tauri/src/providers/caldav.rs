mod collection;
mod discovery;
mod endpoint;
mod error;
mod inventory;
mod provider;
mod response;
#[cfg(test)]
pub(crate) mod test_server;
mod transport;
mod xml;

pub(in crate::providers) use collection::describe_series;
pub use discovery::{DiscoveryError, discover};
pub use endpoint::CalDavEndpoint;
pub(in crate::providers) use error::{http_error, network_error};
pub(in crate::providers) use inventory::{Cursor, Delta};
pub use provider::CalDavProvider;
pub use response::DavResponse;
pub(in crate::providers) use response::retry_delay;
pub(in crate::providers) use transport::platform_trust;
pub use transport::{CalDavTransport, DavRequest, Depth, PutCondition};
