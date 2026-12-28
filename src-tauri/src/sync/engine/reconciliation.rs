use super::super::repository::{OutboxItem, RemoteEvent};
use super::errors::provider_error;
use crate::database::Result;
use crate::providers::{
    CalendarProvider, EventChange, EventField, StoredMutation, StoredMutationV1,
};

use merge::{MergeResult, merge};

pub(super) fn applied(
    provider: &dyn CalendarProvider,
    item: &OutboxItem,
    remote: Option<&RemoteEvent>,
) -> Result<bool> {
    let mutation = provider
        .decode_mutation(&item.mutation)
        .map_err(provider_error)?;

    let (
        StoredMutationV1::Upsert {
            event,
            changed,
            recurrence,
            series,
        },
        Some(remote),
    ) = (mutation, remote)
    else {
        return Ok(false);
    };

    if recurrence.is_some() || series.is_some() {
        return Ok(false);
    }

    let change = EventChange {
        event,
        changed,
        recurrence: None,
    };

    let Some(current) = remote.content.as_ref() else {
        return Ok(false);
    };

    let wanted = &change.event;

    Ok(item.operation == "update"
        && (!change.includes(EventField::Title) || current.title == wanted.title)
        && (!change.includes(EventField::Description) || current.description == wanted.description)
        && (!change.includes(EventField::Location) || current.location == wanted.location)
        && (!change.includes(EventField::Time)
            || (current.all_day, &current.starts_at, &current.ends_at)
                == (wanted.all_day, &wanted.starts_at, &wanted.ends_at)))
}

pub(super) fn rebase(
    provider: &dyn CalendarProvider,
    item: &OutboxItem,
    remote: &RemoteEvent,
    database: &crate::database::Database,
) -> Result<bool> {
    if !item.provider.merges_edits()
        || item.operation != "update"
        || item.attempt_count >= 2
        || remote.deleted
        || remote.etag.is_none()
        || item.base_etag.is_none()
    {
        return Ok(false);
    }
    let Some(base_payload) = item.base_payload.as_deref() else {
        return Ok(false);
    };
    let Ok(base) = provider.decode_event_snapshot(base_payload) else {
        return Ok(false);
    };
    let uid = |payload: &str| {
        serde_json::from_str::<serde_json::Value>(payload)
            .ok()?
            .get("iCalUID")?
            .as_str()
            .filter(|value| !value.is_empty())
            .map(str::to_owned)
    };
    if base.deleted
        || base.recurrence.is_some()
        || base.provider_event_id.is_empty()
        || base.provider_event_id != remote.provider_event_id
        || base.etag.as_deref() != item.base_etag.as_deref()
        || uid(&base.provider_payload).is_none()
        || uid(&base.provider_payload) != uid(&remote.payload)
    {
        return Ok(false);
    }
    let (
        StoredMutationV1::Upsert {
            event: local,
            changed: Some(changed),
            recurrence: None,
            series: None,
        },
        Some(base_content),
        Some(remote_content),
    ) = (
        provider
            .decode_mutation(&item.mutation)
            .map_err(provider_error)?,
        base.event,
        remote.content.as_ref(),
    )
    else {
        return Ok(false);
    };
    if remote.recurrence.is_some() {
        return Ok(false);
    }
    let MergeResult::Merged(merged) = merge(&base_content, &local, remote_content, &changed) else {
        return Ok(false);
    };
    let mut effective = Vec::new();
    if merged.title != remote_content.title {
        effective.push(EventField::Title);
    }
    if merged.description != remote_content.description {
        effective.push(EventField::Description);
    }
    if merged.location != remote_content.location {
        effective.push(EventField::Location);
    }
    if (merged.all_day, &merged.starts_at, &merged.ends_at)
        != (
            remote_content.all_day,
            &remote_content.starts_at,
            &remote_content.ends_at,
        )
    {
        effective.push(EventField::Time);
    }
    let mutation = if effective.is_empty() {
        None
    } else {
        Some(
            StoredMutation::encode(StoredMutationV1::Upsert {
                event: merged.clone(),
                changed: Some(effective),
                recurrence: None,
                series: None,
            })
            .map_err(|_| crate::database::Error::Storage)?,
        )
    };
    database.with(|connection| {
        super::super::repository::rebase_outbox(
            connection,
            item,
            mutation.as_deref(),
            &local,
            &merged,
            remote,
        )
    })
}

mod merge;

#[cfg(test)]
mod tests;
