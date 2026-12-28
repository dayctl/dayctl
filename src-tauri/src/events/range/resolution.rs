use super::model::Stored;
use super::model::{FailedSeries, RangeItem, RangeResult, Snapshot};
use super::{event_start, expand, item};
use crate::database::{Error, Result};
use crate::recurrence::{self, Limits, RecurrenceConfig, Window};

pub fn resolve(snapshot: Snapshot, window: &Window, limits: &Limits) -> Result<RangeResult> {
    let limits = limits.clamped();
    window.validate(&limits).map_err(|error| match error {
        recurrence::Error::Limit(message)
        | recurrence::Error::Invalid(message)
        | recurrence::Error::Unsupported(message) => Error::InvalidRange(message),
    })?;
    let mut keyed = snapshot
        .events
        .into_iter()
        .map(|event| {
            let start = event_start(&event.content, window)?;
            Ok((
                start,
                RangeItem {
                    event,
                    occurrence: None,
                },
            ))
        })
        .collect::<Result<Vec<_>>>()?;
    let mut failed = Vec::new();
    let mut total = 0;
    for stored in snapshot.series {
        let series = match stored {
            Stored::Ready(series) => series,
            Stored::Failed(failure) => {
                failed.push(failure);
                continue;
            }
        };
        match expand(&series, window, &limits) {
            Ok(occurrences) => {
                total += occurrences.len();
                if total > usize::from(limits.max_occurrences) {
                    return Err(Error::InvalidRange(
                        "Too many occurrences in the requested range.",
                    ));
                }
                let recurrence = series
                    .recurrence
                    .rule
                    .as_deref()
                    .filter(|_| {
                        series.recurrence.rdates.is_empty() && series.recurrence.exdates.is_empty()
                    })
                    .and_then(|rule| RecurrenceConfig::from_rule(rule, &series.schedule));
                let pending = snapshot.pending.contains(&series.id);
                keyed.extend(occurrences.iter().map(|occurrence| {
                    let mut item = item(&series, occurrence, window, recurrence.clone());
                    if let Some(reference) = item.occurrence.as_mut() {
                        reference.pending = pending;
                        reference.series_only = snapshot.series_only.contains(&series.id);
                        item.event.sync_state = snapshot
                            .states
                            .get(&reference.id)
                            .max(snapshot.states.get(&series.id))
                            .copied();
                        if let Some(reminders) = snapshot.reminders.get(&series.id) {
                            let found = reminders.at(&reference.original_start);
                            item.event.reminders = found.minutes;
                            item.event.reminders_synced = found.synced;
                        }
                    }
                    (occurrence.schedule.bounds(window.viewer).0, item)
                }));
            }
            Err(error) => failed.push(FailedSeries {
                series_id: series.id.clone(),
                calendar_id: series.calendar_id.clone(),
                error,
            }),
        }
    }
    keyed.sort_by_cached_key(|(start, item)| {
        (
            *start,
            item.event.id.clone(),
            item.occurrence.as_ref().map(|value| value.id.clone()),
        )
    });
    Ok(RangeResult {
        items: keyed.into_iter().map(|(_, item)| item).collect(),
        failed,
    })
}
