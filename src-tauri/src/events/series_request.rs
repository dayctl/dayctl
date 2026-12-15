use rusqlite::Connection;
use serde::{Deserialize, Serialize};

use super::provider_series;
use super::requested::Requested;
use super::series::{self, Details, SeriesInput};
use crate::database::Result;
use crate::recurrence::{Recurrence, RecurrenceConfig, Schedule};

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
    if provider_series::expands_series(connection, &request.calendar_id)? {
        return provider_series::create(connection, request);
    }
    let created = series::create(connection, &request.calendar_id, request.series_input()?)?;

    Ok(CreatedSeries {
        series_id: created.id,
        calendar_id: created.calendar_id,
    })
}

pub fn repeat(
    connection: &mut Connection,
    event_id: &str,
    request: &SeriesRequest,
) -> Result<CreatedSeries> {
    provider_series::repeat(connection, event_id, request)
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

    pub(super) fn schedule(&self) -> Result<Schedule> {
        let requested = Requested::parse(
            self.all_day,
            &self.starts_at,
            &self.ends_at,
            &self.time_zone,
        )?;

        Ok(requested.schedule())
    }
}
