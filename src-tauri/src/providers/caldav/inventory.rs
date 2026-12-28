mod listing;
use listing::Changes;

mod cursor;
mod fetching;
pub(in crate::providers) use cursor::{Cursor, Delta};
use fetching::Fetched;

use super::collection::{Collection, events, same_path};
use super::xml::malformed;
use crate::providers::{ProviderError, ProviderErrorKind, SyncReason};

const BATCH: usize = 50;
const MAX_RESOURCES: usize = 10_000;
const MAX_EVENTS: usize = 50_000;

struct Resource {
    href: String,
    name: String,
}

fn event_id(name: &str, day: &str) -> String {
    if day.is_empty() {
        name.to_owned()
    } else {
        format!("{name}#{day}")
    }
}

impl Collection {
    fn member(&self, href: &str) -> Result<Option<(String, String)>, ProviderError> {
        let url = self.transport.endpoint().resolve_from(&self.url, href)?;

        if same_path(url.path(), self.url.path()) {
            return Ok(None);
        }

        let name = url
            .path()
            .strip_prefix(self.url.path())
            .filter(|name| !name.is_empty() && !name.contains('/'))
            .ok_or_else(malformed)?
            .to_owned();

        Ok(Some((url.path().to_owned(), name)))
    }

    fn changes(&self, previous: &Cursor, version: String) -> Result<Changes, ProviderError> {
        if !previous.version.is_empty() {
            match self.report(previous) {
                Ok(changes) => return Ok(changes),
                Err(error)
                    if matches!(
                        error.kind,
                        ProviderErrorKind::Authentication
                            | ProviderErrorKind::RateLimited
                            | ProviderErrorKind::Network
                            | ProviderErrorKind::TemporarilyUnavailable
                    ) =>
                {
                    return Err(error);
                }
                Err(_) => (),
            }
        }

        self.listing(previous, version)
    }

    pub fn delta(&self, previous: Cursor) -> Result<Delta, ProviderError> {
        let version = self.version()?;
        let mut delta = Delta {
            events: Vec::new(),
            rejected: Vec::new(),
            cursor: previous.clone(),
        };

        if !version.is_empty() && previous.version == version {
            return Ok(delta);
        }

        let changes = self.changes(&previous, version)?;
        let mut fetched = Vec::new();
        for batch in changes.changed.chunks(BATCH) {
            self.fetch_each(batch, &mut fetched)?;
        }
        delta.cursor.version = changes.version;

        for name in changes.removed {
            delta.replace(&name, None);
        }
        for (name, resource) in fetched {
            let (etag, ical) = match resource {
                Fetched::Data { etag, ical } => (etag, ical),
                Fetched::Gone => {
                    delta.replace(&name, None);
                    continue;
                }
                Fetched::TooLarge => {
                    delta.reject(&name, SyncReason::ResponseTooLarge);
                    continue;
                }
            };
            match events(&name, &etag, &ical) {
                Ok(found) => delta.replace(&name, Some((etag, found))),
                Err(_) => delta.reject(&name, SyncReason::UnsupportedResource),
            }
            if delta.events.len() > MAX_EVENTS {
                return Err(ProviderError::malformed(SyncReason::PaginationLimit));
            }
        }

        Ok(delta)
    }
}
