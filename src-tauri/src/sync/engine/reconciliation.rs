use super::super::repository::{OutboxItem, RemoteEvent};
use super::errors::provider_error;
use crate::database::Result;
use crate::providers::{CalendarProvider, EventChange, EventField, StoredMutationV1};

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
