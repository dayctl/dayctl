use serde_json::Value;

use crate::events::model::EventInput;
use crate::providers::{EventChange, EventField};

use super::encoding::{add_recurrence, encode_event};
use super::mapping::map_google_event;
use super::model::GoogleEvent;
use super::ownership::is_owned;

pub(super) fn reconcile(
    existing: &GoogleEvent,
    id: &str,
    change: &EventChange,
    sent: Option<&EventChange>,
    require_ownership: bool,
) -> Option<Option<Value>> {
    if existing.status.as_deref() == Some("cancelled")
        || existing.id != id
        || (require_ownership && !is_owned(existing, id))
    {
        return None;
    }
    let found = map_google_event(existing.clone(), false).ok()?.event?;
    let rules = |change: &EventChange| change.recurrence.as_ref().map(|value| value.rules.clone());
    let recurrence_matches = |change: &EventChange| {
        if existing.recurrence != rules(change) {
            return false;
        }
        let Some(recurrence) = change.recurrence.as_ref().filter(|_| !change.event.all_day) else {
            return true;
        };
        existing
            .start
            .as_ref()
            .and_then(|value| value.time_zone.as_deref())
            == Some(recurrence.time_zone.as_str())
            && existing
                .end
                .as_ref()
                .and_then(|value| value.time_zone.as_deref())
                == Some(recurrence.time_zone.as_str())
    };
    let differing = |wanted: &EventInput| {
        [
            (EventField::Title, found.title != wanted.title),
            (
                EventField::Description,
                found.description != wanted.description,
            ),
            (EventField::Location, found.location != wanted.location),
            (
                EventField::Time,
                (found.all_day, &found.starts_at, &found.ends_at)
                    != (wanted.all_day, &wanted.starts_at, &wanted.ends_at),
            ),
        ]
        .into_iter()
        .filter_map(|(field, differs)| differs.then_some(field))
        .collect::<Vec<_>>()
    };
    let lacking = differing(&change.event);
    if lacking.is_empty() && recurrence_matches(change) {
        return Some(None);
    }

    let sent = sent?;
    if existing
        .etag
        .as_deref()
        .is_none_or(|etag| etag.trim().is_empty())
        || !differing(&sent.event).is_empty()
        || !recurrence_matches(sent)
    {
        return None;
    }
    let mut rest = encode_event(&EventChange {
        event: change.event.clone(),
        changed: Some(lacking),
        recurrence: None,
    });
    if let Some(recurrence) = &change.recurrence
        && !recurrence_matches(change)
    {
        add_recurrence(&mut rest, &change.event, recurrence);
    }
    Some(Some(rest))
}
