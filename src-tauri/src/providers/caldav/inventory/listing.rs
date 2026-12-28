use super::super::Depth;
use super::super::collection::Collection;
use super::super::xml::{DAV, entries, malformed, parse};
use super::cursor::Cursor;
use super::{MAX_RESOURCES, Resource};
use crate::providers::{ProviderError, SyncReason};
use std::collections::BTreeMap;

pub(super) struct Changes {
    pub(super) changed: Vec<Resource>,
    pub(super) removed: Vec<String>,
    pub(super) version: String,
}

impl Collection {
    pub(super) fn listing(
        &self,
        previous: &Cursor,
        version: String,
    ) -> Result<Changes, ProviderError> {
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

    pub(super) fn report(&self, previous: &Cursor) -> Result<Changes, ProviderError> {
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
}
