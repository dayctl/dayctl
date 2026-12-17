use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use super::Depth;
use super::collection::{Collection, events, retained, same_path, tombstone};
use super::xml::{CALDAV, DAV, entries, malformed, parse};
use crate::providers::{ProviderError, ProviderErrorKind, ProviderEvent, SyncReason};

const BATCH: usize = 50;
const MAX_RESOURCES: usize = 10_000;
const MAX_EVENTS: usize = 50_000;

#[derive(Clone, Default, Deserialize, Serialize)]
pub(super) struct Cursor {
    pub month: String,
    version: String,
    resources: BTreeMap<String, (String, Vec<String>)>,
}

impl Cursor {
    pub fn of_month(month: String) -> Self {
        Self {
            month,
            ..Self::default()
        }
    }
}

pub(super) struct Delta {
    pub events: Vec<ProviderEvent>,
    pub rejected: Vec<SyncReason>,
    pub cursor: Cursor,
}

struct Resource {
    href: String,
    name: String,
}

struct Changes {
    changed: Vec<Resource>,
    removed: Vec<String>,
    version: String,
}

enum Fetched {
    Data { etag: String, ical: String },
    Gone,
    TooLarge,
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

    fn listing(&self, previous: &Cursor, version: String) -> Result<Changes, ProviderError> {
        let body = self
            .login()
            .propfind(&self.url, Depth::One, "<d:getetag/><d:resourcetype/>")?;
        let document = parse(&body)?;
        let mut changed = Vec::new();
        let mut present = BTreeMap::new();

        for entry in entries(&document)? {
            let collection = entry
                .prop(DAV, "resourcetype")
                .is_some_and(|kind| kind.children().any(|node| node.is_element()));
            let Some((href, name)) = (!collection)
                .then(|| self.member(&entry.href))
                .transpose()?
                .flatten()
            else {
                continue;
            };
            let etag = entry.text(DAV, "getetag").ok_or_else(malformed)?;
            let etag = etag.trim().to_owned();

            present.insert(name.clone(), ());
            if present.len() > MAX_RESOURCES {
                return Err(ProviderError::malformed(SyncReason::PaginationLimit));
            }
            if previous
                .resources
                .get(&name)
                .is_none_or(|known| known.0 != etag)
            {
                changed.push(Resource { href, name });
            }
        }

        Ok(Changes {
            changed,
            removed: previous
                .resources
                .keys()
                .filter(|name| !present.contains_key(*name))
                .cloned()
                .collect(),
            version,
        })
    }

    fn report(&self, previous: &Cursor) -> Result<Changes, ProviderError> {
        let body = self.login().sync_collection(&self.url, &previous.version)?;
        let document = parse(&body)?;
        let version = document
            .root_element()
            .children()
            .find(|node| node.has_tag_name((DAV, "sync-token")))
            .and_then(|node| node.text())
            .ok_or_else(malformed)?
            .trim()
            .to_owned();
        let mut changed = Vec::new();
        let mut removed = Vec::new();

        for entry in entries(&document)? {
            let Some((href, name)) = self.member(&entry.href)? else {
                return Err(malformed());
            };
            if matches!(entry.status, Some(404 | 410)) {
                removed.push(name);
                continue;
            }
            let etag = entry.text(DAV, "getetag").ok_or_else(malformed)?;
            let etag = etag.trim().to_owned();
            if previous
                .resources
                .get(&name)
                .is_none_or(|known| known.0 != etag)
            {
                changed.push(Resource { href, name });
            }
        }

        if changed.len() > MAX_RESOURCES {
            return Err(ProviderError::malformed(SyncReason::PaginationLimit));
        }

        Ok(Changes {
            changed,
            removed,
            version,
        })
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

    fn fetch_each(
        &self,
        batch: &[Resource],
        found: &mut Vec<(String, Fetched)>,
    ) -> Result<(), ProviderError> {
        match self.multiget(batch) {
            Ok(fetched) => found.extend(fetched),
            Err(error) if error.reason == SyncReason::ResponseTooLarge => match batch {
                [only] => found.push((only.name.clone(), self.single(only)?)),
                _ => {
                    let (left, right) = batch.split_at(batch.len() / 2);
                    self.fetch_each(left, found)?;
                    self.fetch_each(right, found)?;
                }
            },
            Err(error) => return Err(error),
        }

        Ok(())
    }

    fn single(&self, resource: &Resource) -> Result<Fetched, ProviderError> {
        match self.fetch(&resource.name) {
            Ok(Some((ical, etag))) => Ok(Fetched::Data { etag, ical }),
            Ok(None) => Ok(Fetched::Gone),
            Err(error) if error.reason == SyncReason::ResponseTooLarge => Ok(Fetched::TooLarge),
            Err(error) => Err(error),
        }
    }

    fn multiget(&self, batch: &[Resource]) -> Result<Vec<(String, Fetched)>, ProviderError> {
        let hrefs: Vec<String> = batch.iter().map(|resource| resource.href.clone()).collect();
        let body = self.login().multiget(&self.url, &hrefs)?;
        let document = parse(&body)?;
        let mut found: Vec<(String, Fetched)> = Vec::new();

        for entry in entries(&document)? {
            let url = self
                .transport
                .endpoint()
                .resolve_from(&self.url, &entry.href)?;
            let resource = batch
                .iter()
                .find(|resource| same_path(&resource.href, url.path()))
                .ok_or_else(malformed)?;
            let fetched = if matches!(entry.status, Some(404 | 410)) {
                Fetched::Gone
            } else {
                Fetched::Data {
                    etag: entry
                        .text(DAV, "getetag")
                        .ok_or_else(malformed)?
                        .trim()
                        .to_owned(),
                    ical: entry.text(CALDAV, "calendar-data").ok_or_else(malformed)?,
                }
            };
            found.push((resource.name.clone(), fetched));
        }

        if batch
            .iter()
            .any(|resource| !found.iter().any(|(name, _)| *name == resource.name))
        {
            return Err(malformed());
        }

        Ok(found)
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

impl Delta {
    fn replace(&mut self, name: &str, found: Option<(String, Vec<ProviderEvent>)>) {
        let before = self.cursor.resources.remove(name).map(|known| known.1);
        let mut days = Vec::new();

        if let Some((etag, events)) = found {
            days = events
                .iter()
                .map(|event| {
                    event
                        .provider_event_id
                        .split_once('#')
                        .map_or_else(String::new, |(_, day)| day.to_owned())
                })
                .collect();
            self.events.extend(events);
            self.cursor
                .resources
                .insert(name.to_owned(), (etag, days.clone()));
        }

        for day in before.into_iter().flatten() {
            if !days.contains(&day) {
                self.events.push(tombstone(event_id(name, &day)));
            }
        }
    }

    fn reject(&mut self, name: &str, reason: SyncReason) {
        if let Some(known) = self.cursor.resources.get_mut(name) {
            known.0.clear();
        }
        self.cursor.version.clear();
        self.rejected.push(reason);
        self.events.push(retained(name));
    }
}
