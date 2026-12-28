use super::super::super::super::model::Event;
use super::super::super::super::series::Details;
use super::super::Source;
use super::details;
use crate::recurrence::Zone;
use chrono::{DateTime, NaiveDate, NaiveDateTime, Utc};
use std::collections::BTreeMap;

pub(super) fn positions(
    instances: &[Source],
    zone: Zone,
) -> Option<BTreeMap<NaiveDateTime, &Event>> {
    instances
        .iter()
        .map(|instance| {
            let original = &instance.payload["originalStartTime"];
            let position = original["date"]
                .as_str()
                .and_then(|date| date.parse::<NaiveDate>().ok())
                .map(|date| date.and_time(Default::default()))
                .or_else(|| {
                    let instant =
                        DateTime::parse_from_rfc3339(original["dateTime"].as_str()?).ok()?;
                    Some(zone.local(instant.with_timezone(&Utc), chrono_tz::UTC))
                })?;
            Some((position, &instance.event))
        })
        .collect()
}

pub(super) fn most_common_details<'a>(events: impl Iterator<Item = &'a Event>) -> Option<Details> {
    let mut counts: Vec<(Details, usize)> = Vec::new();
    for event in events {
        let details = details(event);
        match counts.iter_mut().find(|(known, _)| *known == details) {
            Some((_, count)) => *count += 1,
            None => counts.push((details, 1)),
        }
    }
    counts
        .into_iter()
        .rev()
        .max_by_key(|(_, count)| *count)
        .map(|(details, _)| details)
}
