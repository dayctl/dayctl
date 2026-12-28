mod replacement;
pub use replacement::replacement;

use super::super::google::{GoogleApiError, GoogleEvent};
use super::boundary::{Boundary, date_text, length};
use super::exceptions::CARRIED;
use super::{original, unsupported};
use serde_json::{Map, Value};
use time::{Date, Duration, UtcOffset};

pub fn truncated(lines: &[String], original: Boundary) -> Result<Vec<String>, GoogleApiError> {
    let until = match original {
        Boundary::Day(day) => date_text(day.previous_day().ok_or_else(unsupported)?, ""),
        Boundary::Instant(instant) => {
            let last = instant.to_offset(UtcOffset::UTC) - Duration::SECOND;
            format!(
                "{}T{:02}{:02}{:02}Z",
                date_text(last.date(), ""),
                last.hour(),
                last.minute(),
                last.second()
            )
        }
    };
    let mut kept = Vec::new();
    for line in lines {
        if let Some(rule) = line.strip_prefix("RRULE:") {
            let mut parts: Vec<&str> = rule
                .split(';')
                .filter(|part| !part.starts_with("COUNT=") && !part.starts_with("UNTIL="))
                .collect();
            let end = format!("UNTIL={until}");
            parts.push(&end);
            kept.push(format!("RRULE:{}", parts.join(";")));
        } else if let Some(line) = dates(line, original.day(), false)? {
            kept.push(line);
        }
    }
    Ok(kept)
}

pub(super) fn dates(
    line: &str,
    boundary: Date,
    later: bool,
) -> Result<Option<String>, GoogleApiError> {
    let (name, values) = line.split_once(':').ok_or_else(unsupported)?;
    if !name.starts_with("RDATE") && !name.starts_with("EXDATE") {
        return Err(unsupported());
    }
    let limit = date_text(boundary, "");
    let mut kept = Vec::new();
    for value in values.split(',') {
        let day = value.get(..8).ok_or_else(unsupported)?;
        if (day >= limit.as_str()) == later {
            kept.push(value);
        }
    }
    Ok((!kept.is_empty()).then(|| format!("{name}:{}", kept.join(","))))
}

pub fn has_extra_dates(lines: Option<&[String]>) -> bool {
    lines
        .unwrap_or_default()
        .iter()
        .any(|line| !line.starts_with("RRULE:"))
}

pub(super) fn overrides(
    instance: &GoogleEvent,
    master: &GoogleEvent,
) -> Result<Map<String, Value>, GoogleApiError> {
    let mut changed = Map::new();
    for (name, own, inherited) in [
        ("summary", &instance.summary, &master.summary),
        ("description", &instance.description, &master.description),
        ("location", &instance.location, &master.location),
    ] {
        if own != inherited {
            changed.insert(name.into(), own.clone().into());
        }
    }
    for name in CARRIED {
        if let Some(value) = instance.extra.get(name)
            && master.extra.get(name) != Some(value)
        {
            changed.insert(name.into(), value.clone());
        }
    }
    let start = Boundary::read(instance.start.as_ref())?;
    if start.key() != original(instance)?.key() || length(instance)? != length(master)? {
        changed.insert("start".into(), start.json());
        changed.insert("end".into(), Boundary::read(instance.end.as_ref())?.json());
    }
    Ok(changed)
}

pub(super) const ASSIGNED: [&str; 13] = [
    "id",
    "etag",
    "htmlLink",
    "iCalUID",
    "sequence",
    "created",
    "updated",
    "creator",
    "organizer",
    "kind",
    "recurringEventId",
    "originalStartTime",
    "hangoutLink",
];
