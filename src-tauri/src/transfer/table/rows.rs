use crate::events::model::EventInput;
use crate::events::portable::{Portable, PortableContent};
use crate::events::series::Details;
use crate::recurrence::{Schedule, Zone};
use chrono::{DateTime, NaiveDate, SecondsFormat, TimeDelta, Utc};
use chrono_tz::Tz;

pub(super) fn cell(row: &[String], column: Option<usize>) -> &str {
    column
        .and_then(|column| row.get(column))
        .map_or("", |cell| cell.trim())
}

pub(super) fn optional(text: &str) -> Option<String> {
    (!text.is_empty()).then(|| text.to_owned())
}

pub(super) fn input(details: &Details, schedule: &Schedule, viewer: Tz) -> EventInput {
    let (starts_at, ends_at) = match schedule {
        Schedule::AllDay { start, days } => (
            start.to_string(),
            (*start + TimeDelta::days((*days).into())).to_string(),
        ),
        Schedule::Timed { .. } => {
            let (start, end) = schedule.bounds(viewer);
            let text =
                |instant: DateTime<Utc>| instant.to_rfc3339_opts(SecondsFormat::Millis, true);
            (text(start), text(end))
        }
    };
    EventInput {
        calendar_id: None,
        title: details.title.clone(),
        all_day: matches!(schedule, Schedule::AllDay { .. }),
        starts_at,
        ends_at,
        location: details.location.clone(),
        description: details.description.clone(),
    }
}

pub fn row(portable: &Portable, viewer: Tz) -> Vec<String> {
    let first = portable.first(viewer);
    let (rule, zone) = match &portable.content {
        PortableContent::Series(series, _) => (
            series.recurrence.rule.clone().unwrap_or_default(),
            match series.schedule {
                Schedule::Timed {
                    zone: Zone::Named(zone),
                    ..
                } => zone,
                Schedule::Timed {
                    zone: Zone::Utc, ..
                } => chrono_tz::UTC,
                _ => viewer,
            },
        ),
        PortableContent::Event(_) => (String::new(), viewer),
    };
    let (start, end) = if first.all_day {
        let last = first
            .ends_at
            .parse::<NaiveDate>()
            .map(|date| (date - TimeDelta::days(1)).to_string());
        (first.starts_at.clone(), last.unwrap_or_default())
    } else {
        let local = |text: &str| {
            text.parse::<DateTime<Utc>>()
                .map(|instant| {
                    instant
                        .with_timezone(&zone)
                        .format("%Y-%m-%d %H:%M:%S")
                        .to_string()
                })
                .unwrap_or_default()
        };
        (local(&first.starts_at), local(&first.ends_at))
    };
    vec![
        first.title,
        start,
        end,
        first.all_day.to_string(),
        first.location.unwrap_or_default(),
        first.description.unwrap_or_default(),
        rule,
        if first.all_day {
            String::new()
        } else {
            zone.name().to_owned()
        },
        portable.uid.clone(),
    ]
}
