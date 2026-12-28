use super::super::occurrence_queue;
use super::super::projection;
use super::super::repository::{self};
use super::super::series_edit_request::DeleteRequest;
use super::super::series_mutation::{Outcome, Scope};
use super::{check_revision, is_instance, outcome, unsupported};
use crate::database::Result;
use crate::providers::SeriesScope;
use rusqlite::Connection;

pub fn delete(connection: &mut Connection, request: &DeleteRequest) -> Result<Outcome> {
    let mut series = scope(request.scope);
    if projection::is_projected(connection, &request.series_id)? {
        let instance = is_instance(connection, &request.series_id)?;
        if matches!(request.scope, Scope::Occurrence) && !instance {
            occurrence_queue::queue(
                connection,
                &request.series_id,
                &request.original_start,
                None,
            )?;
            return Ok(outcome(
                &request.series_id,
                &request.original_start,
                &request.expected_revision,
                true,
            ));
        }
        if !matches!(request.scope, Scope::Series) || instance {
            return Err(unsupported(
                "Wait until the server has this series, or delete all events.",
            ));
        }
        series = None;
    } else {
        check_revision(connection, &request.series_id, &request.expected_revision)?;
    }
    repository::delete_scoped(connection, &request.series_id, series)?;
    Ok(outcome(
        &request.series_id,
        &request.original_start,
        &request.expected_revision,
        true,
    ))
}

pub(super) fn scope(scope: Scope) -> Option<SeriesScope> {
    match scope {
        Scope::Occurrence => None,
        Scope::Following => Some(SeriesScope::Following),
        Scope::Series => Some(SeriesScope::Series),
    }
}
