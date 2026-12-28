mod session;
pub(super) use session::Session;

mod boundary;
mod exceptions;
mod master;
pub(super) use boundary::{Boundary, moved_by, moved_until, shifted};
use exceptions::{carry, intended_fields, later_exceptions, revisions};
pub(super) use exceptions::{contains, is_exception};
pub(super) use master::{has_extra_dates, replacement, truncated};

use serde_json::{Value, json};

use super::google::{GoogleApiError, GoogleEvent, is_owned};
use super::google_series::{Plan, record};

const MAX_INSTANCE_PAGES: usize = 100;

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
