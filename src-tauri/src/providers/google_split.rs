use serde_json::{Map, Value, json};
use time::format_description::well_known::{Iso8601, Rfc3339};
use time::{Date, Duration, OffsetDateTime, UtcOffset};

use crate::events::validation::format_timestamp;

use super::google::{
    GoogleApi, GoogleApiError, GoogleEvent, GoogleEventDateTime, encode_event, is_owned,
};
use super::google_series::{Plan, record};
use super::{EventChange, EventField, SeriesChange};

const MAX_INSTANCE_PAGES: usize = 100;

const ASSIGNED: [&str; 13] = [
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

const CARRIED: [&str; 5] = [
    "colorId",
    "attendees",
    "reminders",
    "visibility",
    "transparency",
];

pub(super) struct Session<'a> {
    pub(super) api: &'a GoogleApi,
    pub(super) token: &'a str,
    pub(super) calendar_id: &'a str,
}

impl Session<'_> {
    pub(super) fn find(&self, id: &str) -> Result<Option<GoogleEvent>, GoogleApiError> {
        match self.api.get_event(self.token, self.calendar_id, id) {
            Ok(event) if event.status.as_deref() != Some("cancelled") => Ok(Some(event)),
            Ok(_) => Ok(None),
            Err(error) if matches!(error.status, Some(404 | 410)) => Ok(None),
            Err(error) => Err(error),
        }
    }

    pub(super) fn raw(&self, id: &str) -> Result<Option<GoogleEvent>, GoogleApiError> {
        match self.api.get_event(self.token, self.calendar_id, id) {
            Ok(event) => Ok(Some(event)),
            Err(error) if matches!(error.status, Some(404 | 410)) => Ok(None),
            Err(error) => Err(error),
        }
    }

    pub(super) fn patch(
        &self,
        id: &str,
        etag: Option<&str>,
        body: &Value,
    ) -> Result<(), GoogleApiError> {
        let etag = etag
            .filter(|etag| !etag.trim().is_empty())
            .ok_or_else(changed_elsewhere)?;
        self.api
            .patch_event(self.token, self.calendar_id, id, Some(etag), body)
            .map(drop)
    }

    pub(super) fn delete(&self, id: &str, etag: Option<&str>) -> Result<(), GoogleApiError> {
        let etag = etag
            .filter(|etag| !etag.trim().is_empty())
            .ok_or_else(changed_elsewhere)?;
        self.api
            .delete_event(self.token, self.calendar_id, id, Some(etag))
    }

    pub(super) fn instances(&self, id: &str) -> Result<Vec<GoogleEvent>, GoogleApiError> {
        let mut found = Vec::new();
        let mut page: Option<String> = None;
        for _ in 0..MAX_INSTANCE_PAGES {
            let next =
                self.api
                    .list_instances(self.token, self.calendar_id, id, page.as_deref())?;
            for item in next.items {
                found.push(serde_json::from_value(item).map_err(|_| unsupported())?);
            }
            page = next.next_page_token;
            if page.is_none() {
                return Ok(found);
            }
        }
        Err(unsupported())
    }
}

#[derive(Clone, Copy)]
pub(super) enum Boundary {
    Day(Date),
    Instant(OffsetDateTime),
}

impl Boundary {
    pub(super) fn read(value: Option<&GoogleEventDateTime>) -> Result<Self, GoogleApiError> {
        let value = value.ok_or_else(unsupported)?;
        let text = value
            .date
            .as_deref()
            .or(value.date_time.as_deref())
            .ok_or_else(unsupported)?;
        Self::parse(text)
    }

    pub(super) fn parse(text: &str) -> Result<Self, GoogleApiError> {
        if text.len() == 10 {
            return Date::parse(text, &Iso8601::DATE)
                .map(Self::Day)
                .map_err(|_| unsupported());
        }
        OffsetDateTime::parse(text, &Rfc3339)
            .map(Self::Instant)
            .map_err(|_| unsupported())
    }

    pub(super) fn key(self) -> i128 {
        match self {
            Self::Day(day) => i128::from(day.to_julian_day()),
            Self::Instant(instant) => instant.unix_timestamp_nanos(),
        }
    }

    fn day(self) -> Date {
        match self {
            Self::Day(day) => day,
            Self::Instant(instant) => instant.date(),
        }
    }

    pub(super) fn text(self) -> String {
        match self {
            Self::Day(day) => date_text(day, "-"),
            Self::Instant(instant) => instant.format(&Rfc3339).unwrap_or_default(),
        }
    }

    fn json(self) -> Value {
        match self {
            Self::Day(day) => json!({"date": date_text(day, "-"), "dateTime": null}),
            Self::Instant(instant) => {
                let instant = instant.to_offset(UtcOffset::UTC);
                json!({"dateTime": format_timestamp(instant), "date": null})
            }
        }
    }

    fn after(self, length: Duration) -> Self {
        match self {
            Self::Day(day) => Self::Day(day + length),
            Self::Instant(instant) => Self::Instant(instant + length),
        }
    }
}

fn length(event: &GoogleEvent) -> Result<Duration, GoogleApiError> {
    match (
        Boundary::read(event.start.as_ref())?,
        Boundary::read(event.end.as_ref())?,
    ) {
        (Boundary::Day(start), Boundary::Day(end)) => Ok(end - start),
        (Boundary::Instant(start), Boundary::Instant(end)) => Ok(end - start),
        _ => Err(unsupported()),
    }
}

fn date_text(day: Date, separator: &str) -> String {
    let (year, month, day) = (day.year(), u8::from(day.month()), day.day());
    format!("{year:04}{separator}{month:02}{separator}{day:02}")
}

pub(super) fn changed_elsewhere() -> GoogleApiError {
    GoogleApiError::refused(409, "remoteChanged")
}

pub(super) fn matches(event: &GoogleEvent, body: &Value) -> bool {
    let have = serde_json::to_value(event).unwrap_or_default();
    [
        "summary",
        "description",
        "location",
        "start",
        "end",
        "recurrence",
    ]
    .into_iter()
    .all(|name| {
        body.get(name).is_none_or(|want| {
            contains(&have[name], want) || (want.as_str() == Some("") && have[name].is_null())
        })
    })
}

pub(super) fn unsupported() -> GoogleApiError {
    GoogleApiError::refused(400, "unsupportedRecurrence")
}

pub(super) fn has_exceptions() -> GoogleApiError {
    GoogleApiError::refused(400, "seriesHasExceptions")
}

pub(super) fn original(instance: &GoogleEvent) -> Result<Boundary, GoogleApiError> {
    Boundary::read(
        instance
            .original_start_time
            .as_ref()
            .or(instance.start.as_ref()),
    )
}

pub(super) fn shifted(
    base: Boundary,
    change: &EventChange,
    series: &SeriesChange,
) -> Result<(Value, Value), GoogleApiError> {
    let event = &change.event;
    let (start, end) = (
        Boundary::parse(&event.starts_at)?,
        Boundary::parse(&event.ends_at)?,
    );
    let (start, end) = match (
        base,
        start,
        end,
        Boundary::parse(&series.previous_starts_at)?,
    ) {
        (Boundary::Day(base), Boundary::Day(start), Boundary::Day(end), Boundary::Day(_)) => {
            (Boundary::Day(base), Boundary::Day(base + (end - start)))
        }
        (
            Boundary::Instant(base),
            Boundary::Instant(start),
            Boundary::Instant(end),
            Boundary::Instant(previous),
        ) => {
            let moved = base + (start - previous);
            (
                Boundary::Instant(moved),
                Boundary::Instant(moved + (end - start)),
            )
        }
        _ => return Err(unsupported()),
    };
    Ok((start.json(), end.json()))
}

pub(super) fn moved_by(change: &EventChange, series: &SeriesChange) -> Option<Duration> {
    match (
        Boundary::parse(&change.event.starts_at).ok()?,
        Boundary::parse(&series.previous_starts_at).ok()?,
    ) {
        (Boundary::Instant(start), Boundary::Instant(previous)) => Some(start - previous),
        _ => None,
    }
}

pub(super) fn moved_until(lines: &[String], by: Duration) -> Vec<String> {
    let moved = |part: &str| -> Option<String> {
        let value = part.strip_prefix("UNTIL=")?;
        let text = format!(
            "{}-{}-{}:{}:{}Z",
            value.get(..4)?,
            value.get(4..6)?,
            value.get(6..11)?,
            value.get(11..13)?,
            value.get(13..15)?
        );
        let Ok(Boundary::Instant(until)) = Boundary::parse(&text) else {
            return None;
        };
        let until = (until + by).to_offset(UtcOffset::UTC);
        Some(format!(
            "UNTIL={}T{:02}{:02}{:02}Z",
            date_text(until.date(), ""),
            until.hour(),
            until.minute(),
            until.second()
        ))
    };
    lines
        .iter()
        .map(|line| match line.strip_prefix("RRULE:") {
            Some(rule) => {
                let parts: Vec<String> = rule
                    .split(';')
                    .map(|part| moved(part).unwrap_or_else(|| part.to_owned()))
                    .collect();
                format!("RRULE:{}", parts.join(";"))
            }
            None => line.clone(),
        })
        .collect()
}

pub(super) fn truncated(
    lines: &[String],
    original: Boundary,
) -> Result<Vec<String>, GoogleApiError> {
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

fn dates(line: &str, boundary: Date, later: bool) -> Result<Option<String>, GoogleApiError> {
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

pub(super) fn has_extra_dates(lines: Option<&[String]>) -> bool {
    lines
        .unwrap_or_default()
        .iter()
        .any(|line| !line.starts_with("RRULE:"))
}

pub(super) fn replacement(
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

fn overrides(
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

pub(super) fn is_exception(instance: &GoogleEvent, master: &GoogleEvent) -> bool {
    instance.status.as_deref() == Some("cancelled")
        || overrides(instance, master).map_or(true, |changed| !changed.is_empty())
}

pub(super) fn contains(have: &Value, want: &Value) -> bool {
    match want {
        Value::Object(want) => want
            .iter()
            .all(|(name, value)| contains(&have[name.as_str()], value)),
        Value::String(want) => have.as_str().is_some_and(|have| {
            have == want
                || matches!(
                    (Boundary::parse(have), Boundary::parse(want)),
                    (Ok(have), Ok(want)) if have.key() == want.key()
                )
        }),

        Value::Null => have.is_null() || have.as_str() == Some(""),
        other => have == other,
    }
}

fn later_exceptions(
    session: &Session<'_>,
    old: &GoogleEvent,
    boundary: Boundary,
) -> Result<Vec<GoogleEvent>, GoogleApiError> {
    let mut found = Vec::new();
    for instance in session.instances(&old.id)? {
        if original(&instance)?.key() >= boundary.key() && is_exception(&instance, old) {
            found.push(instance);
        }
    }
    Ok(found)
}

fn revisions(events: &[GoogleEvent]) -> Vec<(&str, Option<&str>)> {
    let mut found: Vec<_> = events
        .iter()
        .map(|event| (event.id.as_str(), event.etag.as_deref()))
        .collect();
    found.sort_unstable();
    found
}

pub(super) fn finish(
    session: &Session<'_>,
    plan: &Plan,
    new_id: &str,
    save: &mut dyn FnMut(&str) -> bool,
) -> Result<(), GoogleApiError> {
    let Some(old) = session.find(&plan.master_id)? else {
        return if plan.recheck {
            Ok(())
        } else {
            Err(GoogleApiError::refused(404, "deleted"))
        };
    };
    if old.recurrence.as_ref() == Some(&plan.truncated) {
        return if plan.ending || plan.recheck {
            Ok(())
        } else {
            Err(changed_elsewhere())
        };
    }
    if !plan.recheck && old.etag != plan.master_etag {
        return Err(changed_elsewhere());
    }
    let boundary = Boundary::parse(&plan.boundary)?;
    let truncated = if old.recurrence.as_ref() == Some(&plan.recurrence) {
        plan.truncated.clone()
    } else {
        truncated(old.recurrence.as_deref().unwrap_or_default(), boundary)?
    };
    let mut new = session
        .find(new_id)?
        .ok_or_else(|| GoogleApiError::refused(404, "deleted"))?;
    if !is_owned(&new, new_id) {
        return Err(changed_elsewhere());
    }
    if !matches(&new, &plan.body) {
        if !plan.recheck {
            return Err(changed_elsewhere());
        }
        let etag = new.etag.as_deref().ok_or_else(changed_elsewhere)?;
        session.patch(new_id, Some(etag), &intended_fields(&plan.body))?;
        new = session
            .find(new_id)?
            .ok_or_else(|| GoogleApiError::refused(404, "deleted"))?;
        if !is_owned(&new, new_id) || !matches(&new, &plan.body) {
            return Err(changed_elsewhere());
        }
    }
    let exceptions = later_exceptions(session, &old, boundary)?;
    if !exceptions.is_empty() {
        let targets = session.instances(new_id)?;
        for exception in &exceptions {
            let day = original(exception)?.day();
            let mut matching = targets.iter().filter(|target| {
                target.recurring_event_id.as_deref() == Some(new_id)
                    && original(target).is_ok_and(|start| start.day() == day)
            });
            let (Some(target), None) = (matching.next(), matching.next()) else {
                return Err(has_exceptions());
            };
            carry(session, exception, &old, target, &new)?;
        }
    }
    let mut ending = plan.clone();
    ending.replaced = true;
    ending.ending = true;
    ending.truncated.clone_from(&truncated);
    record(save, &ending)?;
    if revisions(&later_exceptions(session, &old, boundary)?) != revisions(&exceptions) {
        return Err(changed_elsewhere());
    }
    session.patch(
        &plan.master_id,
        old.etag.as_deref(),
        &json!({ "recurrence": truncated }),
    )?;
    let updated = session
        .find(&plan.master_id)?
        .ok_or_else(|| GoogleApiError::refused(404, "deleted"))?;
    if updated.recurrence.as_ref() != Some(&ending.truncated) {
        return Err(changed_elsewhere());
    }
    Ok(())
}

fn intended_fields(body: &Value) -> Value {
    let mut fields = Map::new();
    for name in [
        "summary",
        "description",
        "location",
        "start",
        "end",
        "recurrence",
        "extendedProperties",
    ] {
        if let Some(value) = body.get(name) {
            fields.insert(name.to_owned(), value.clone());
        }
    }
    Value::Object(fields)
}

fn carry(
    session: &Session<'_>,
    exception: &GoogleEvent,
    old: &GoogleEvent,
    target: &GoogleEvent,
    new: &GoogleEvent,
) -> Result<(), GoogleApiError> {
    let cancelled = |event: &GoogleEvent| event.status.as_deref() == Some("cancelled");
    if cancelled(exception) {
        if cancelled(target) {
            return Ok(());
        }
        if is_exception(target, new) {
            return Err(changed_elsewhere());
        }
        return session.delete(&target.id, target.etag.as_deref());
    }
    let wanted = Value::Object(overrides(exception, old)?);
    if !cancelled(target) && contains(&serde_json::to_value(target).unwrap_or_default(), &wanted) {
        return Ok(());
    }
    if is_exception(target, new) {
        return Err(changed_elsewhere());
    }
    session.patch(&target.id, target.etag.as_deref(), &wanted)
}
