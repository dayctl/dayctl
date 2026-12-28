mod accounts;
mod conflicts;
mod events;
mod model;
mod pages;
pub use accounts::{
    account_identity, connected_account_ids, record_attempt, record_error, record_unavailable,
    retry_deferred, set_retry_after, stored_account_identity, targets,
};
pub(super) use conflicts::{local_version, record_conflict};
pub(super) use events::{insert_link, instances_of, update_event};
pub(super) use model::ConflictLocal;
pub use model::{EventChanges, OutboxItem, RemoteEvent, SyncTarget};
pub use pages::{begin_full_sync, finish_sync, persist_page};

use time::OffsetDateTime;

mod moves;
mod outbox;

pub use moves::{check_move, complete_move, is_same_event};
pub use outbox::{
    advance_resource, claim_outbox, complete_outbox, fail_outbox, mark_reconnect_required,
    pending_outbox, rebase_outbox, record_create_conflict, record_outbox_conflict,
    release_conflicted_moves, retry_failed, save_progress,
};

pub(super) fn now() -> String {
    format_datetime(OffsetDateTime::now_utc())
}

fn format_datetime(value: OffsetDateTime) -> String {
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        value.year(),
        u8::from(value.month()),
        value.day(),
        value.hour(),
        value.minute(),
        value.second(),
        value.millisecond()
    )
}
