mod resuming;
use resuming::{resume, series_patch};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::google::{
    GoogleApiError, GoogleEvent, GoogleProvider, is_owned, map_google_event, mark_owned,
};
use super::google_split::{self as split, Boundary, Session, changed_elsewhere};
use super::{ProviderCredential, ProviderError, ProviderEvent, SeriesOperation, SeriesScope};

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Plan {
    #[serde(default)]
    pub(super) replaced: bool,
    #[serde(default)]
    pub(super) ending: bool,
    #[serde(default)]
    pub(super) recheck: bool,
    pub(super) master_id: String,
    pub(super) master_etag: Option<String>,
    pub(super) boundary: String,
    pub(super) recurrence: Vec<String>,
    pub(super) truncated: Vec<String>,
    pub(super) body: Value,
}

struct Saved {
    plan: Option<Plan>,
    confirmed: bool,
}

pub(super) fn change(
    provider: &GoogleProvider,
    credential: &mut ProviderCredential,
    operation: &SeriesOperation<'_>,
    new_id: &str,
    save: &mut dyn FnMut(&str) -> bool,
) -> Result<Option<ProviderEvent>, ProviderError> {
    let progress: Value = operation
        .progress
        .and_then(|progress| serde_json::from_str(progress).ok())
        .unwrap_or_default();
    let saved = Saved {
        confirmed: progress["recheck"] == true,
        plan: serde_json::from_value(progress).ok(),
    };
    let current = provider.request(credential, |token| {
        let session = Session {
            api: &provider.api,
            token,
            calendar_id: operation.calendar_id,
        };
        run(&session, operation, &saved, new_id, save)
    })?;
    current
        .map(|event| map_google_event(event, false))
        .transpose()
}

fn run(
    session: &Session<'_>,
    operation: &SeriesOperation<'_>,
    saved: &Saved,
    new_id: &str,
    save: &mut dyn FnMut(&str) -> bool,
) -> Result<Option<GoogleEvent>, GoogleApiError> {
    let SeriesOperation {
        instance_id,
        change,
        series,
        if_match,
        ..
    } = *operation;
    if let Some(plan) = &saved.plan
        && let Some(outcome) = resume(session, operation, plan, new_id, save)?
    {
        return Ok(outcome);
    }

    let instance = session.find(instance_id)?;
    let gone = instance.is_none();
    let instance = match instance {
        Some(instance) if instance.etag.as_deref() == Some(if_match) => instance,
        Some(_) => return Err(changed_elsewhere()),
        None => {
            let cancelled = session.raw(instance_id)?;
            let master_id = cancelled
                .as_ref()
                .and_then(|event| event.recurring_event_id.clone())
                .or_else(|| Some(instance_id.rsplit_once('_')?.0.to_owned()))
                .ok_or_else(split::unsupported)?;
            match cancelled {
                _ if change.is_none() && session.find(&master_id)?.is_none() => return Ok(None),
                Some(cancelled) if change.is_none() && saved.confirmed => cancelled,
                _ => return Err(GoogleApiError::refused(404, "deleted")),
            }
        }
    };
    let master_id = instance
        .recurring_event_id
        .as_deref()
        .ok_or_else(split::unsupported)?;
    let Some(master) = session.find(master_id)? else {
        return change
            .is_none()
            .then_some(None)
            .ok_or_else(|| GoogleApiError::refused(404, "deleted"));
    };
    let original = split::original(&instance)?;
    let first = original.key() == Boundary::read(master.start.as_ref())?.key();
    let mut plan = Plan {
        replaced: false,
        ending: false,
        recheck: false,
        master_id: master_id.to_owned(),
        master_etag: master.etag.clone(),
        boundary: original.text(),
        recurrence: master.recurrence.clone().ok_or_else(split::unsupported)?,
        truncated: Vec::new(),
        body: Value::Null,
    };

    if series.scope == SeriesScope::Series || first {
        let Some(change) = change else {
            record(save, &plan)?;
            session.delete(master_id, master.etag.as_deref())?;
            return Ok(None);
        };
        plan.body = series_patch(session, &master, change, series)?;
        record(save, &plan)?;
        session.patch(master_id, master.etag.as_deref(), &plan.body)?;
        return if gone {
            Ok(None)
        } else {
            session.find(instance_id)
        };
    }

    plan.truncated = split::truncated(&plan.recurrence, original)?;
    let Some(change) = change else {
        record(save, &plan)?;
        session.patch(
            master_id,
            master.etag.as_deref(),
            &json!({ "recurrence": plan.truncated }),
        )?;
        return Ok(None);
    };
    plan.body = split::replacement(session, &master, original, change, series)?;
    mark_owned(&mut plan.body, new_id);
    record(save, &plan)?;
    match session.find(new_id)? {
        None => {
            session
                .api
                .insert_event(session.token, session.calendar_id, new_id, &plan.body)?;
        }
        Some(existing) if is_owned(&existing, new_id) && split::matches(&existing, &plan.body) => {}
        Some(_) => return Err(changed_elsewhere()),
    }
    plan.replaced = true;
    record(save, &plan)?;
    split::finish(session, &plan, new_id, save)?;
    Ok(None)
}

pub(super) fn record(
    save: &mut dyn FnMut(&str) -> bool,
    plan: &Plan,
) -> Result<(), GoogleApiError> {
    let text = serde_json::to_string(plan).map_err(|_| split::unsupported())?;
    if save(&text) {
        Ok(())
    } else {
        Err(GoogleApiError::transport())
    }
}
