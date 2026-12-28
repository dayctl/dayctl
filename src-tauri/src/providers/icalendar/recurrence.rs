mod expansion;
mod instances;
pub(super) use expansion::Series;
pub use instances::Instance;
pub(super) use instances::{instances, split, strays};

use chrono::{DateTime, Utc};
use chrono_tz::Tz;
use ical_wire::tree::{
    cst::{IcalCst, IcalItem},
    line::IcalLine,
};
use serde_json::{Value, json};

use super::{CodecError, property};
use crate::providers::windows_zones;

type Result<T> = std::result::Result<T, CodecError>;

const DAY: &str = "%Y%m%d";
pub(super) const INSTANT: &str = "%Y-%m-%dT%H:%M:%S.000Z";

pub(super) fn tzid(line: &IcalLine<'_>) -> Option<String> {
    if line.raw_value_str().ends_with('Z') {
        return None;
    }
    line.params
        .iter()
        .find(|param| param.name.get().eq_ignore_ascii_case("TZID"))
        .and_then(|param| param.values.first())
        .map(|value| value.get().trim_matches('"').to_owned())
}

pub(super) fn instant(value: &str) -> Result<DateTime<Utc>> {
    value.parse().map_err(|_| CodecError::InvalidEvent)
}

pub(super) fn lines<'c, 'a>(
    event: &'c IcalCst<'a>,
    name: &'static str,
) -> impl Iterator<Item = &'c IcalLine<'a>> {
    event.items.iter().filter_map(move |item| match item {
        IcalItem::Prop(line) if line.name.get().eq_ignore_ascii_case(name) => Some(line),
        _ => None,
    })
}

pub(super) fn cancelled(event: &IcalCst<'_>) -> Result<bool> {
    Ok(property(event, "STATUS")?
        .is_some_and(|line| line.raw_value_str().eq_ignore_ascii_case("CANCELLED")))
}

pub(super) fn master_description(calendar: &IcalCst<'_>, viewer: Tz) -> Result<Option<Value>> {
    let (Some(master), _) = split(calendar)? else {
        return Ok(None);
    };
    let series = Series::of(calendar, master, viewer)?;
    let (starts_at, ends_at) = series.range(series.schedule.position())?;
    let zone = match (&series.zone, &series.tzid) {
        (Some(_), Some(tzid)) => windows_zones::zone(tzid).map(|zone| zone.name().to_owned()),
        _ => Some("UTC".to_owned()),
    };
    let rule = property(master, "RRULE")?.map(IcalLine::raw_value_str);
    let extra = lines(master, "RDATE").next().is_some();
    let key = if series.zone.is_some() {
        "dateTime"
    } else {
        "date"
    };
    let mut value = json!({
        "start": { key: starts_at, "timeZone": zone },
        "end": { key: ends_at, "timeZone": zone },
    });

    if let (Some(rule), Some(_), false) = (rule, &zone, extra) {
        value["recurrence"] = json!([format!("RRULE:{rule}")]);
    }

    Ok(Some(value))
}
