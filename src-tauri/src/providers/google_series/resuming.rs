use super::super::google::{GoogleApiError, GoogleEvent, encode_event, is_owned};
use super::super::google_split::{self as split, Boundary, Session, changed_elsewhere};
use super::super::{EventChange, EventField, SeriesChange, SeriesOperation};
use super::{Plan, record};
use serde_json::Value;

pub(super) fn resume(
    session: &Session<'_>,
    operation: &SeriesOperation<'_>,
    plan: &Plan,
    new_id: &str,
    save: &mut dyn FnMut(&str) -> bool,
) -> Result<Option<Option<GoogleEvent>>, GoogleApiError> {
    let mut plan = plan.clone();
    if plan.replaced {
        split::finish(session, &plan, new_id, save)?;
        return Ok(Some(None));
    }
    let splitting = !plan.truncated.is_empty();
    if operation.change.is_none() {
        let master = session.find(&plan.master_id)?;
        let done = match master {
            None => true,
            Some(master) => splitting && master.recurrence.as_ref() == Some(&plan.truncated),
        };
        return Ok(done.then_some(None));
    }
    if !splitting {
        let applied = session.find(&plan.master_id)?.is_some_and(|master| {
            split::contains(
                &serde_json::to_value(&master).unwrap_or_default(),
                &plan.body,
            )
        });
        return Ok(if applied {
            Some(session.find(operation.instance_id)?)
        } else {
            None
        });
    }
    match session.find(new_id)? {
        Some(existing) if !is_owned(&existing, new_id) => return Err(changed_elsewhere()),
        Some(existing) if !plan.recheck && !split::matches(&existing, &plan.body) => {
            return Err(changed_elsewhere());
        }
        Some(_) => {}
        None if plan.recheck => return Ok(None),
        None => {
            let master = session
                .find(&plan.master_id)?
                .ok_or_else(|| GoogleApiError::refused(404, "deleted"))?;
            if master.etag != plan.master_etag {
                return Err(changed_elsewhere());
            }
            session
                .api
                .insert_event(session.token, session.calendar_id, new_id, &plan.body)?;
        }
    }
    plan.replaced = true;
    record(save, &plan)?;
    split::finish(session, &plan, new_id, save)?;
    Ok(Some(None))
}

pub(super) fn series_patch(
    session: &Session<'_>,
    master: &GoogleEvent,
    change: &EventChange,
    series: &SeriesChange,
) -> Result<Value, GoogleApiError> {
    let mut body = encode_event(change);
    let retimed = change.includes(EventField::Time);
    if retimed || series.rules.is_some() {
        let base = Boundary::read(master.start.as_ref())?;
        let (start, end) = split::shifted(base, change, series)?;
        body["start"] = start;
        body["end"] = end;
        if series.rules.is_some()
            && !change.event.all_day
            && let Some(time_zone) = master
                .start
                .as_ref()
                .and_then(|start| start.time_zone.as_ref())
        {
            body["start"]["timeZone"] = time_zone.clone().into();
            body["end"]["timeZone"] = time_zone.clone().into();
        }
        if split::has_extra_dates(master.recurrence.as_deref())
            || session
                .instances(&master.id)?
                .iter()
                .any(|instance| split::is_exception(instance, master))
        {
            return Err(split::has_exceptions());
        }
    }
    if let Some(rules) = &series.rules {
        body["recurrence"] = rules.clone().into();
    } else if let Some(by) = split::moved_by(change, series).filter(|_| retimed) {
        let lines = master.recurrence.as_deref().unwrap_or_default();
        let moved = split::moved_until(lines, by);
        if moved != lines {
            body["recurrence"] = moved.into();
        }
    }
    Ok(body)
}
