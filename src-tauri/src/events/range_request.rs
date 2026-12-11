use chrono::{NaiveDate, NaiveTime};
use serde::Deserialize;

use crate::database::{Error, Result};
use crate::recurrence::{Limits, Window, Zone};

const DATE: &str = "%Y-%m-%d";
const MAX_ZONE_LENGTH: usize = 64;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RangeRequest {
    pub start_date: String,
    pub end_date: String,
    pub time_zone: String,
}

impl RangeRequest {
    pub fn window(&self, limits: &Limits) -> Result<Window> {
        let invalid = Error::InvalidRange("Invalid date range.");
        let date = |text: &str| {
            NaiveDate::parse_from_str(text, DATE)
                .ok()
                .filter(|parsed| parsed.format(DATE).to_string() == text)
        };
        let (Some(first), Some(end)) = (date(&self.start_date), date(&self.end_date)) else {
            return Err(invalid);
        };
        if self.time_zone.len() > MAX_ZONE_LENGTH {
            return Err(Error::InvalidRange("Unsupported time zone."));
        }
        let Zone::Named(viewer) = Zone::named(&self.time_zone)
            .map_err(|_| Error::InvalidRange("Unsupported time zone."))?
        else {
            return Err(Error::InvalidRange("Unsupported time zone."));
        };
        let midnight =
            |day: NaiveDate| Zone::Named(viewer).instant(day.and_time(NaiveTime::MIN), viewer);
        let window = Window {
            start: midnight(first),
            end: midnight(end),
            viewer,
        };
        window
            .validate(&limits.clamped())
            .map_err(|error| match error {
                crate::recurrence::Error::Limit(message)
                | crate::recurrence::Error::Invalid(message)
                | crate::recurrence::Error::Unsupported(message) => Error::InvalidRange(message),
            })?;
        Ok(window)
    }
}
