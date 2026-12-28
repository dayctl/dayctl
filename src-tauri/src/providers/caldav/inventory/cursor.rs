use super::super::collection::{retained, tombstone};
use super::event_id;
use crate::providers::{ProviderEvent, SyncReason};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Clone, Default, Deserialize, Serialize)]
pub struct Cursor {
    pub month: String,
    pub(super) version: String,
    pub(super) resources: BTreeMap<String, (String, Vec<String>)>,
}

impl Cursor {
    pub fn of_month(month: String) -> Self {
        Self {
            month,
            ..Self::default()
        }
    }
}

pub struct Delta {
    pub events: Vec<ProviderEvent>,
    pub rejected: Vec<SyncReason>,
    pub cursor: Cursor,
}

impl Delta {
    pub(super) fn replace(&mut self, name: &str, found: Option<(String, Vec<ProviderEvent>)>) {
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

    pub(super) fn reject(&mut self, name: &str, reason: SyncReason) {
        if let Some(known) = self.cursor.resources.get_mut(name) {
            known.0.clear();
        }
        self.cursor.version.clear();
        self.rejected.push(reason);
        self.events.push(retained(name));
    }
}
