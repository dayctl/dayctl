use rusqlite::Connection;
use serde::Deserialize;

use super::provider_series;
use super::requested::Requested;
use super::series::Details;
use super::series_mutation::{self, Edit, Outcome, Scope, Target};
use crate::database::Result;
use crate::recurrence::RecurrenceConfig;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EventContent {
    pub title: String,
    pub location: Option<String>,
    pub description: Option<String>,
    pub all_day: bool,
    pub starts_at: String,
    pub ends_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UpdateRequest {
    pub series_id: String,
    pub original_start: String,
    pub expected_revision: String,
    pub scope: Scope,
    pub event: EventContent,
    pub time_zone: String,
    pub recurrence: Option<RecurrenceConfig>,
    pub discard_confirmation: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DeleteRequest {
    pub series_id: String,
    pub original_start: String,
    pub expected_revision: String,
    pub scope: Scope,
}

pub fn update(connection: &mut Connection, request: &UpdateRequest) -> Result<Outcome> {
    if provider_series::is_provider_event(connection, &request.series_id)? {
        return provider_series::update(connection, request);
    }
    let event = &request.event;
    let edit = Edit {
        details: Details {
            title: event.title.clone(),
            location: event.location.clone(),
            description: event.description.clone(),
        },
        requested: Requested::parse(
            event.all_day,
            &event.starts_at,
            &event.ends_at,
            &request.time_zone,
        )?,
        recurrence: request.recurrence.clone(),
        binding: format!(
            "{:?}",
            (
                &request.series_id,
                &request.original_start,
                &request.expected_revision,
                request.scope,
                &request.event,
                &request.time_zone,
                &request.recurrence,
            )
        ),
        confirmation: request.discard_confirmation.clone(),
    };
    series_mutation::update(
        connection,
        &Target {
            series_id: request.series_id.clone(),
            original_start: request.original_start.clone(),
            expected_revision: request.expected_revision.clone(),
        },
        request.scope,
        &edit,
    )
}

pub fn delete(connection: &mut Connection, request: &DeleteRequest) -> Result<Outcome> {
    if provider_series::is_provider_event(connection, &request.series_id)? {
        return provider_series::delete(connection, request);
    }
    series_mutation::delete(
        connection,
        &Target {
            series_id: request.series_id.clone(),
            original_start: request.original_start.clone(),
            expected_revision: request.expected_revision.clone(),
        },
        request.scope,
    )
}
