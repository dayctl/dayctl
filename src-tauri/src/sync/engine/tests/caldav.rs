mod discovery;
mod inbound;
mod invitations;
mod outbound;

mod fixture;
mod server;
use fixture::{Fixture, fixture};
use server::{delta, full, gone, ics, inventory, multistatus, resource, response, token};

use super::fixtures::*;
use super::*;
use crate::providers::caldav::test_server::{Reply, Server as DavServer};
use crate::providers::caldav::{CalDavProvider, CalDavTransport, discover};

struct Resolver(CalDavProvider);

impl ProviderResolver for Resolver {
    fn resolve(
        &self,
        _identity: &ProviderAccountIdentity,
    ) -> Result<&dyn CalendarProvider, ProviderError> {
        Ok(&self.0)
    }
}
mod live;
mod series;
