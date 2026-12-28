mod reading;

use super::super::mapping;
use super::{MAX_EVENTS, MAX_PAGES, OutlookProvider, WINDOW_DAYS};
use crate::events::model::EventInput;
use crate::providers::{
    ProviderCredential, ProviderError, ProviderErrorKind, SyncCursor, SyncPage, SyncReason,
};
use chrono::{DateTime, SecondsFormat, TimeDelta, Utc};
use oauth2::url::Url;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Deserialize, Serialize)]
pub(super) struct Cursor {
    month: String,
    link: String,
}

#[derive(Deserialize)]
pub(super) struct Snapshot {
    event: EventInput,
}

pub(super) fn window(now: DateTime<Utc>) -> (String, String) {
    let format = |moment: DateTime<Utc>| moment.to_rfc3339_opts(SecondsFormat::Secs, true);
    let days = TimeDelta::days(WINDOW_DAYS);
    (format(now - days), format(now + days))
}

pub(super) fn items(value: &Value) -> Result<&Vec<Value>, ProviderError> {
    value["value"]
        .as_array()
        .ok_or(ProviderError::malformed(SyncReason::InvalidJson))
}

impl OutlookProvider {
    pub(super) fn collect(
        &self,
        credential: &mut ProviderCredential,
        first: Url,
    ) -> Result<(Vec<Value>, Option<String>), ProviderError> {
        let mut found = Vec::new();
        let mut seen = BTreeSet::new();
        let mut url = first;
        for _ in 0..MAX_PAGES {
            if !seen.insert(url.to_string()) {
                return Err(ProviderError::malformed(SyncReason::InvalidPageToken));
            }
            let page = self.get(credential, url)?;
            found.extend(items(&page)?.iter().cloned());
            if found.len() > MAX_EVENTS {
                break;
            }
            match mapping::text(&page, "@odata.nextLink") {
                Some(next) => url = self.api.link(next)?,
                None => {
                    return Ok((
                        found,
                        mapping::text(&page, "@odata.deltaLink").map(str::to_owned),
                    ));
                }
            }
        }
        Err(ProviderError::malformed(SyncReason::PaginationLimit))
    }

    pub(super) fn synchronize(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        cursor: Option<&SyncCursor>,
        _page: Option<&str>,
        _free_busy: bool,
    ) -> Result<SyncPage, ProviderError> {
        let now = Utc::now();
        let month = now.format("%Y-%m").to_string();
        let (start, end) = window(now);
        let range = [
            ("startDateTime", start.as_str()),
            ("endDateTime", end.as_str()),
        ];
        let url = match cursor {
            Some(cursor) => {
                let cursor = serde_json::from_str::<Cursor>(&cursor.0)
                    .ok()
                    .filter(|cursor| cursor.month == month)
                    .ok_or(ProviderError::new(
                        ProviderErrorKind::CursorExpired,
                        SyncReason::CursorExpired,
                    ))?;
                self.api.link(&cursor.link)?
            }
            None => self.api.url(
                &["me", "calendars", calendar_id, "calendarView", "delta"],
                &range,
            )?,
        };
        let (mut found, link) = self.collect(credential, url)?;
        let link = link.ok_or(ProviderError::malformed(SyncReason::MissingSyncCursor))?;

        let mut masters = BTreeMap::new();
        for value in &found {
            if value["type"] == "seriesMaster" {
                masters.insert(mapping::id(value)?.to_owned(), value.clone());
            }
        }
        let mut replaced = Vec::new();
        if cursor.is_some() {
            for id in masters.keys() {
                let url = self.api.url(
                    &["me", "calendars", calendar_id, "events", id, "instances"],
                    &range,
                )?;
                let (instances, _) = self.collect(credential, url)?;
                found.retain(|value| mapping::text(value, "seriesMasterId") != Some(id));
                found.extend(instances);
                replaced.push(id.clone());
            }
        }

        let mut events = Vec::new();
        let mut rejected = Vec::new();
        for value in &found {
            if value.get("@removed").is_some() {
                replaced.push(mapping::id(value)?.to_owned());
                events.push(mapping::event(value)?);
                continue;
            }
            let mapped = match value["type"].as_str() {
                Some("seriesMaster") => continue,
                Some("occurrence") => {
                    let series = mapping::text(value, "seriesMasterId")
                        .ok_or(ProviderError::malformed(SyncReason::MissingEventId))?;
                    if !masters.contains_key(series) {
                        let master = self.read(credential, calendar_id, series)?;
                        masters.insert(series.to_owned(), master.unwrap_or(Value::Null));
                    }
                    mapping::event(&mapping::occurrence(value, &masters[series]))
                }
                _ => mapping::event(value),
            };
            match mapped {
                Ok(event) => events.push(event),
                Err(error) => rejected.push(error.reason),
            }
        }
        let cursor = serde_json::to_string(&Cursor { month, link })
            .map_err(|_| ProviderError::malformed(SyncReason::InvalidJson))?;
        Ok(SyncPage {
            events,
            next_page: None,
            next_cursor: Some(SyncCursor(cursor)),
            default_reminders: None,
            rejected,
            replaced_series: replaced,
        })
    }
}
