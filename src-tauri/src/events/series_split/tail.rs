use super::super::series::Series;
use super::super::series_mutation::{Edit, current_config, refuse};
use super::super::series_rows::encode_schedule;
use super::CANNOT_SPLIT;
use crate::database::{MutationKind, Result};
use crate::recurrence::{
    RecurrenceConfig, RecurrenceEnd, Schedule, retarget_until, rule_count, survives_a_new_start,
    with_count,
};
use chrono::NaiveDateTime;

pub(super) fn tail_rule(
    series: &Series,
    position: NaiveDateTime,
    before: u32,
    edit: &Edit,
    schedule: &Schedule,
) -> Result<Option<String>> {
    let Some(rule) = &series.recurrence.rule else {
        return Ok(None);
    };
    let remaining = |count: u32| {
        count
            .checked_sub(before)
            .filter(|left| *left > 0)
            .ok_or_else(|| refuse(MutationKind::Unsupported, CANNOT_SPLIT))
    };
    let Some(config) = &edit.recurrence else {
        if !survives_a_new_start(rule) {
            return Err(refuse(MutationKind::Unsupported, CANNOT_SPLIT));
        }
        let text = match rule_count(rule) {
            Some(count) => with_count(rule, remaining(count)?)?,
            None if same_frame(series, position, schedule) => rule.clone(),
            None => retarget_until(rule, &series.schedule, schedule)?,
        };
        return Ok(Some(text));
    };
    let mut config: RecurrenceConfig = config.clone();
    let end_unchanged = current_config(series).is_some_and(|current| current.end == config.end);
    if let (true, RecurrenceEnd::AfterCount { count }) = (end_unchanged, &config.end) {
        config.end = RecurrenceEnd::AfterCount {
            count: remaining(*count)?,
        };
    }
    Ok(Some(config.rule(schedule)?))
}

pub(super) fn same_frame(series: &Series, position: NaiveDateTime, schedule: &Schedule) -> bool {
    let (before, after) = (encode_schedule(&series.schedule), encode_schedule(schedule));

    before.kind == after.kind
        && before.zone == after.zone
        && position.time() == schedule.position().time()
}
