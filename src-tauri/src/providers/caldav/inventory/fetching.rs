use super::super::collection::{Collection, same_path};
use super::super::xml::{CALDAV, DAV, entries, malformed, parse};
use super::Resource;
use crate::providers::{ProviderError, SyncReason};

pub(super) enum Fetched {
    Data { etag: String, ical: String },
    Gone,
    TooLarge,
}

impl Collection {
    pub(super) fn fetch_each(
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

    pub(super) fn single(&self, resource: &Resource) -> Result<Fetched, ProviderError> {
        match self.fetch(&resource.name) {
            Ok(Some((ical, etag))) => Ok(Fetched::Data { etag, ical }),
            Ok(None) => Ok(Fetched::Gone),
            Err(error) if error.reason == SyncReason::ResponseTooLarge => Ok(Fetched::TooLarge),
            Err(error) => Err(error),
        }
    }

    pub(super) fn multiget(
        &self,
        batch: &[Resource],
    ) -> Result<Vec<(String, Fetched)>, ProviderError> {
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
}
