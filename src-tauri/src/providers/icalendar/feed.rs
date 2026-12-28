mod component;
use component::{Component, property, seconds, text, unfold, zone_name};

use std::collections::{BTreeMap, BTreeSet};

use sha2::{Digest, Sha256};

use super::{CodecError, MAX_DEPTH, MAX_RESOURCE_BYTES};

pub const MAX_FEED_BYTES: usize = 16 * 1024 * 1024;
pub const MAX_FEED_EVENTS: usize = 20_000;

pub struct FeedResource {
    pub uid: String,
    pub ical: String,
}

pub struct Feed {
    pub name: Option<String>,
    pub refresh_seconds: Option<i64>,
    pub resources: Vec<FeedResource>,
}

#[derive(Default)]
struct Group {
    master: Option<Component>,
    overrides: BTreeMap<String, Component>,
}

pub fn digest(value: &[u8]) -> String {
    Sha256::digest(value)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

impl Feed {
    pub fn parse(raw: &[u8]) -> Result<Self, CodecError> {
        if raw.len() > MAX_FEED_BYTES {
            return Err(CodecError::TooLarge);
        }
        let raw = unfold(raw)?;
        let mut feed = Self {
            name: None,
            refresh_seconds: None,
            resources: Vec::new(),
        };
        let mut open: Vec<String> = Vec::new();
        let mut component = Component::default();
        let mut zones: BTreeMap<String, Vec<String>> = BTreeMap::new();
        let mut events = Vec::new();
        let mut calendars = 0;

        for line in raw.split('\n').filter(|line| !line.trim().is_empty()) {
            let (name, parameters, value) = property(line).unwrap_or((line, "", ""));
            let name = name.trim().to_ascii_uppercase();
            let depth = open.len();

            if name == "BEGIN" {
                let kind = value.trim().to_ascii_uppercase();
                if (depth == 0) != (kind == "VCALENDAR") || depth >= MAX_DEPTH {
                    return Err(CodecError::InvalidResource);
                }
                if depth == 1 {
                    component = Component::default();
                }
                open.push(kind);
            } else if depth == 0 {
                return Err(CodecError::InvalidResource);
            }

            match (depth, name.as_str()) {
                (_, "BEGIN") => (),
                (1, "X-WR-CALNAME" | "NAME") if feed.name.is_none() => feed.name = text(value),
                (1, "REFRESH-INTERVAL" | "X-PUBLISHED-TTL") => {
                    feed.refresh_seconds = feed.refresh_seconds.or_else(|| seconds(value));
                }
                (1, "VERSION") if value.trim() != "2.0" => {
                    return Err(CodecError::InvalidResource);
                }
                (2, "UID") => component.uid = value.trim().to_owned(),
                (2, "TZID") => component.starts = value.trim().to_owned(),
                (2, "RECURRENCE-ID") => component.recurrence_id = value.trim().to_owned(),
                (2, "DTSTART") => component.starts = value.trim().to_owned(),
                (2, "SEQUENCE") => component.sequence = value.trim().parse().unwrap_or(0),
                _ => (),
            }
            if depth >= 1 && open.len() >= 2 {
                component
                    .zones
                    .extend(zone_name(parameters).map(str::to_owned));
                component.lines.push(line.to_owned());
            }

            if name == "END" {
                if open.pop().as_deref() != Some(value.trim().to_ascii_uppercase().as_str()) {
                    return Err(CodecError::InvalidResource);
                }
                match (open.len(), value.trim().to_ascii_uppercase().as_str()) {
                    (0, _) => calendars += 1,
                    (1, "VTIMEZONE") => {
                        let component = std::mem::take(&mut component);
                        zones.entry(component.starts).or_insert(component.lines);
                    }
                    (1, "VEVENT") => {
                        events.push(std::mem::take(&mut component));
                        if events.len() > MAX_FEED_EVENTS {
                            return Err(CodecError::TooLarge);
                        }
                    }
                    _ => (),
                }
            }
        }

        if !open.is_empty() || calendars == 0 {
            return Err(CodecError::InvalidResource);
        }
        feed.resources = group(events)
            .into_iter()
            .map(|(uid, group)| FeedResource {
                uid,
                ical: group.write(&zones),
            })
            .collect();
        Ok(feed)
    }
}

fn group(events: Vec<Component>) -> BTreeMap<String, Group> {
    let mut groups: BTreeMap<String, Group> = BTreeMap::new();
    for mut event in events {
        if event.uid.is_empty() {
            event.uid = digest(event.lines.join("\n").as_bytes());
            let line = format!("UID:{}", event.uid);
            event.lines.insert(1, line);
        }
        let group = groups.entry(event.uid.clone()).or_default();
        if !event.recurrence_id.is_empty() {
            let newer = group
                .overrides
                .get(&event.recurrence_id)
                .is_none_or(|known| known.sequence <= event.sequence);
            if newer {
                group.overrides.insert(event.recurrence_id.clone(), event);
            }
            continue;
        }
        match &group.master {
            Some(known) if known.sequence > event.sequence => (),
            Some(known) if known.sequence == event.sequence && known.starts != event.starts => {
                let separate = format!("{}\n{}", event.uid, event.starts);
                groups.entry(separate).or_default().master = Some(event);
            }
            _ => group.master = Some(event),
        }
    }
    groups
}

impl Group {
    fn write(&self, zones: &BTreeMap<String, Vec<String>>) -> String {
        let events: Vec<&Component> = self.master.iter().chain(self.overrides.values()).collect();
        let used: BTreeSet<&String> = events.iter().flat_map(|event| &event.zones).collect();
        let mut ical = String::from("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//dayctl//EN\r\n");
        let lines = used
            .into_iter()
            .filter_map(|zone| zones.get(zone))
            .chain(events.into_iter().map(|event| &event.lines))
            .flatten();
        for line in lines {
            ical.push_str(line);
            ical.push_str("\r\n");
            if ical.len() > MAX_RESOURCE_BYTES {
                break;
            }
        }
        ical.push_str("END:VCALENDAR\r\n");
        ical
    }
}

#[cfg(test)]
mod tests;
