use crate::events::model::EventInput;
use crate::providers::EventField;

#[derive(Debug, PartialEq)]
pub(crate) enum MergeResult {
    Merged(EventInput),
    Conflict(Vec<EventField>),
}

pub(crate) fn merge(
    base: &EventInput,
    local: &EventInput,
    remote: &EventInput,
    changed: &[EventField],
) -> MergeResult {
    let mut result = remote.clone();
    let mut conflicts = Vec::new();

    macro_rules! field {
        ($kind:expr, $name:ident) => {
            if changed.contains(&$kind) {
                if remote.$name == base.$name || remote.$name == local.$name {
                    result.$name = local.$name.clone();
                } else if local.$name != base.$name {
                    conflicts.push($kind);
                }
            }
        };
    }

    field!(EventField::Title, title);
    field!(EventField::Description, description);
    field!(EventField::Location, location);

    if changed.contains(&EventField::Time) {
        let time = |event: &EventInput| {
            (
                event.starts_at.clone(),
                event.ends_at.clone(),
                event.all_day,
            )
        };

        if time(remote) == time(base) || time(remote) == time(local) {
            result.starts_at = local.starts_at.clone();
            result.ends_at = local.ends_at.clone();
            result.all_day = local.all_day;
        } else if time(local) != time(base) {
            conflicts.push(EventField::Time);
        }
    }

    if conflicts.is_empty() {
        MergeResult::Merged(result)
    } else {
        MergeResult::Conflict(conflicts)
    }
}
