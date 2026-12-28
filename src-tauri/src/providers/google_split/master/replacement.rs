use super::super::super::google::{GoogleApiError, GoogleEvent, encode_event};
use super::super::super::{EventChange, EventField, SeriesChange};
use super::super::boundary::{Boundary, length, moved_by, moved_until, shifted};
use super::super::exceptions::is_exception;
use super::super::{Session, has_exceptions, original, unsupported};
use super::{ASSIGNED, dates};
use serde_json::Value;

pub fn replacement(
    session: &Session<'_>,
    master: &GoogleEvent,
    boundary: Boundary,
    change: &EventChange,
    series: &SeriesChange,
) -> Result<Value, GoogleApiError> {
    let lines = master.recurrence.as_deref().ok_or_else(unsupported)?;
    let retimed = change.includes(EventField::Time);
    let mut before = 0_u32;
    let mut later_exceptions = false;
    for instance in session.instances(&master.id)? {
        if original(&instance)?.key() < boundary.key() {
            before += 1;
        } else if is_exception(&instance, master) {
            later_exceptions = true;
        }
    }
    let mut later_dates = Vec::new();
    let mut extra_before = 0_u32;
    for line in lines.iter().filter(|line| !line.starts_with("RRULE:")) {
        later_dates.extend(dates(line, boundary.day(), true)?);
        if line.starts_with("RDATE") {
            extra_before += dates(line, boundary.day(), false)?
                .map_or(0, |line| line.split(',').count() as u32);
        }
    }

    if retimed && later_exceptions {
        let (start, _) = shifted(boundary, change, series)?;
        let start = start["dateTime"]
            .as_str()
            .map(Boundary::parse)
            .transpose()?;
        if start.is_some_and(|start| start.day() != boundary.day()) {
            return Err(has_exceptions());
        }
    }
    let recurrence = if let Some(rules) = &series.rules {
        if later_exceptions || !later_dates.is_empty() {
            return Err(has_exceptions());
        }
        rules.clone()
    } else {
        if retimed && !later_dates.is_empty() {
            return Err(has_exceptions());
        }

        let used = before.saturating_sub(extra_before);
        let mut kept: Vec<String> = lines
            .iter()
            .filter_map(|line| line.strip_prefix("RRULE:"))
            .map(|rule| {
                let parts: Vec<String> = rule
                    .split(';')
                    .map(|part| {
                        match part
                            .strip_prefix("COUNT=")
                            .and_then(|n| n.parse::<u32>().ok())
                        {
                            Some(count) => format!("COUNT={}", count.saturating_sub(used).max(1)),
                            None => part.to_owned(),
                        }
                    })
                    .collect();
                format!("RRULE:{}", parts.join(";"))
            })
            .collect();
        kept.extend(later_dates);
        match moved_by(change, series).filter(|_| retimed) {
            Some(by) => moved_until(&kept, by),
            None => kept,
        }
    };

    let mut body = serde_json::to_value(master).map_err(|_| unsupported())?;
    let object = body.as_object_mut().ok_or_else(unsupported)?;
    object.retain(|name, value| !value.is_null() && !ASSIGNED.contains(&name.as_str()));
    body["recurrence"] = recurrence.into();
    let patch = encode_event(change);
    for name in ["summary", "description", "location"] {
        if let Some(value) = patch.get(name) {
            body[name] = value.clone();
        }
    }
    let (start, end) = if retimed {
        shifted(boundary, change, series)?
    } else {
        (boundary.json(), boundary.after(length(master)?).json())
    };
    for (name, times) in [("start", start), ("end", end)] {
        let zone = body[name]["timeZone"].clone();
        body[name] = times;
        let side = body[name].as_object_mut().ok_or_else(unsupported)?;
        side.retain(|_, value| !value.is_null());
        if !zone.is_null() {
            side.insert("timeZone".into(), zone);
        }
    }
    Ok(body)
}
