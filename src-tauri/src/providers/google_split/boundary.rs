use super::super::google::{GoogleApiError, GoogleEvent, GoogleEventDateTime};
use super::super::{EventChange, SeriesChange};
use super::unsupported;
use crate::events::validation::format_timestamp;
use serde_json::{Value, json};
use time::format_description::well_known::{Iso8601, Rfc3339};
use time::{Date, Duration, OffsetDateTime, UtcOffset};

#[derive(Clone, Copy)]
pub enum Boundary {
    Day(Date),
    Instant(OffsetDateTime),
}

impl Boundary {
    pub fn read(value: Option<&GoogleEventDateTime>) -> Result<Self, GoogleApiError> {
        let value = value.ok_or_else(unsupported)?;
        let text = value
            .date
            .as_deref()
            .or(value.date_time.as_deref())
            .ok_or_else(unsupported)?;
        Self::parse(text)
    }

    pub fn parse(text: &str) -> Result<Self, GoogleApiError> {
        if text.len() == 10 {
            return Date::parse(text, &Iso8601::DATE)
                .map(Self::Day)
                .map_err(|_| unsupported());
        }
        OffsetDateTime::parse(text, &Rfc3339)
            .map(Self::Instant)
            .map_err(|_| unsupported())
    }

    pub fn key(self) -> i128 {
        match self {
            Self::Day(day) => i128::from(day.to_julian_day()),
            Self::Instant(instant) => instant.unix_timestamp_nanos(),
        }
    }

    pub(super) fn day(self) -> Date {
        match self {
            Self::Day(day) => day,
            Self::Instant(instant) => instant.date(),
        }
    }

    pub fn text(self) -> String {
        match self {
            Self::Day(day) => date_text(day, "-"),
            Self::Instant(instant) => instant.format(&Rfc3339).unwrap_or_default(),
        }
    }

    pub(super) fn json(self) -> Value {
        match self {
            Self::Day(day) => json!({"date": date_text(day, "-"), "dateTime": null}),
            Self::Instant(instant) => {
                let instant = instant.to_offset(UtcOffset::UTC);
                json!({"dateTime": format_timestamp(instant), "date": null})
            }
        }
    }

    pub(super) fn after(self, length: Duration) -> Self {
        match self {
            Self::Day(day) => Self::Day(day + length),
            Self::Instant(instant) => Self::Instant(instant + length),
        }
    }
}

pub(super) fn length(event: &GoogleEvent) -> Result<Duration, GoogleApiError> {
    match (
        Boundary::read(event.start.as_ref())?,
        Boundary::read(event.end.as_ref())?,
    ) {
        (Boundary::Day(start), Boundary::Day(end)) => Ok(end - start),
        (Boundary::Instant(start), Boundary::Instant(end)) => Ok(end - start),
        _ => Err(unsupported()),
    }
}

pub(super) fn date_text(day: Date, separator: &str) -> String {
    let (year, month, day) = (day.year(), u8::from(day.month()), day.day());
    format!("{year:04}{separator}{month:02}{separator}{day:02}")
}

pub fn shifted(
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

pub fn moved_by(change: &EventChange, series: &SeriesChange) -> Option<Duration> {
    match (
        Boundary::parse(&change.event.starts_at).ok()?,
        Boundary::parse(&series.previous_starts_at).ok()?,
    ) {
        (Boundary::Instant(start), Boundary::Instant(previous)) => Some(start - previous),
        _ => None,
    }
}

pub fn moved_until(lines: &[String], by: Duration) -> Vec<String> {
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
