use super::merge::{MergeResult, merge};
use crate::events::model::EventInput;
use crate::providers::EventField;

fn event() -> EventInput {
    EventInput {
        title: "Planning".into(),
        starts_at: "2026-12-19T12:00:00Z".into(),
        ends_at: "2026-12-19T13:00:00Z".into(),
        ..Default::default()
    }
}

#[test]
fn independent_changes_are_merged() {
    let base = event();
    let mut local = base.clone();
    let mut remote = base.clone();

    local.title = "Meeting".into();
    remote.location = Some("Office".into());

    let mut expected = remote.clone();
    expected.title = local.title.clone();

    assert_eq!(
        merge(&base, &local, &remote, &[EventField::Title]),
        MergeResult::Merged(expected)
    );
}

#[test]
fn identical_changes_are_not_conflicts() {
    let base = event();
    let mut local = base.clone();
    local.title = "Meeting".into();

    assert_eq!(
        merge(&base, &local, &local, &[EventField::Title]),
        MergeResult::Merged(local.clone())
    );
}

#[test]
fn a_local_revert_preserves_a_remote_change() {
    let base = event();
    let local = base.clone();
    let mut remote = base.clone();
    remote.title = "Remote title".into();

    assert_eq!(
        merge(&base, &local, &remote, &[EventField::Title]),
        MergeResult::Merged(remote)
    );
}

#[test]
fn a_revision_change_without_content_change_is_safe_to_merge() {
    let base = event();
    let mut local = base.clone();
    local.title = "Meeting".into();
    let mut remote = base.clone();
    remote.description = Some("Provider metadata update".into());

    let mut expected = remote.clone();
    expected.title = local.title.clone();
    assert_eq!(
        merge(&base, &local, &remote, &[EventField::Title]),
        MergeResult::Merged(expected)
    );
}

#[test]
fn divergent_changes_require_resolution() {
    let base = event();
    let mut local = base.clone();
    let mut remote = base.clone();

    local.title = "Meeting".into();
    remote.title = "Workshop".into();

    assert_eq!(
        merge(&base, &local, &remote, &[EventField::Title]),
        MergeResult::Conflict(vec![EventField::Title])
    );
}

#[test]
fn time_changes_are_atomic() {
    let base = event();
    let mut local = base.clone();
    let mut remote = base.clone();

    local.starts_at = "2026-12-19T11:00:00Z".into();
    remote.ends_at = "2026-12-19T14:00:00Z".into();

    assert_eq!(
        merge(&base, &local, &remote, &[EventField::Time]),
        MergeResult::Conflict(vec![EventField::Time])
    );
}
