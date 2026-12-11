use chrono::{DateTime, NaiveDate};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};

use super::series::{self, Details, SeriesInput};
use crate::database::{Error, Result};
use crate::recurrence::{Recurrence, RecurrenceConfig, Schedule, Zone};

const DATE: &str = "%Y-%m-%d";
const MAX_ZONE_LENGTH: usize = 64;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SeriesRequest {
    pub calendar_id: String,
    pub title: String,
    pub location: Option<String>,
    pub description: Option<String>,
    pub all_day: bool,
    pub starts_at: String,
    pub ends_at: String,
    pub time_zone: String,
    pub recurrence: RecurrenceConfig,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatedSeries {
    pub series_id: String,
    pub calendar_id: String,
}

pub fn create(connection: &mut Connection, request: &SeriesRequest) -> Result<CreatedSeries> {
    let created = series::create(connection, &request.calendar_id, request.series_input()?)?;

    Ok(CreatedSeries {
        series_id: created.id,
        calendar_id: created.calendar_id,
    })
}

impl SeriesRequest {
    pub fn series_input(&self) -> Result<SeriesInput> {
        let schedule = self.schedule()?;
        schedule.validate()?;
        let rule = self.recurrence.rule(&schedule)?;

        Ok(SeriesInput {
            details: Details {
                title: self.title.clone(),
                location: self.location.clone(),
                description: self.description.clone(),
            },
            schedule,
            recurrence: Recurrence {
                rule: Some(rule),
                ..Recurrence::default()
            },
        })
    }

    fn schedule(&self) -> Result<Schedule> {
        let invalid = || Error::Invalid("Invalid event date or time.");
        if self.all_day {
            let date = |text: &str| {
                NaiveDate::parse_from_str(text, DATE)
                    .ok()
                    .filter(|parsed| parsed.format(DATE).to_string() == text)
            };
            let (Some(start), Some(end)) = (date(&self.starts_at), date(&self.ends_at)) else {
                return Err(invalid());
            };
            let days = u32::try_from((end - start).num_days()).map_err(|_| invalid())?;
            return Ok(Schedule::AllDay { start, days });
        }
        if self.time_zone.len() > MAX_ZONE_LENGTH {
            return Err(Error::Invalid("Unsupported time zone."));
        }
        let Zone::Named(tz) = Zone::named(&self.time_zone)? else {
            return Err(Error::Invalid("Unsupported time zone."));
        };
        let start = DateTime::parse_from_rfc3339(&self.starts_at).map_err(|_| invalid())?;
        let end = DateTime::parse_from_rfc3339(&self.ends_at).map_err(|_| invalid())?;
        let seconds = u32::try_from((end - start).num_seconds()).map_err(|_| invalid())?;
        Ok(Schedule::Timed {
            start: start.with_timezone(&tz).naive_local(),
            zone: Zone::Named(tz),
            seconds,
        })
    }
}
