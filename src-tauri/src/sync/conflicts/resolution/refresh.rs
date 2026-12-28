use super::super::model::ConflictRecord;
use crate::database::Result;
use crate::sync::repository::{self, RemoteEvent, SyncTarget};
use rusqlite::Connection;

pub fn refresh(
    connection: &mut Connection,
    record: &ConflictRecord,
    remote: Option<&RemoteEvent>,
) -> Result<()> {
    let transaction = connection.transaction()?;
    let target = SyncTarget {
        account_id: record.account_id.clone(),
        calendar_id: record.calendar_id.clone(),
        provider_calendar_id: record.provider_calendar_id.clone(),
        provider: record.provider.clone(),
        access_level: record.access_level.clone(),
        sync_token: None,
        generation: 0,
        retry_after: None,
    };
    let etag = remote.and_then(|event| event.etag.clone());
    repository::record_conflict(&transaction, &target, &record.event_id, remote, &etag)?;
    transaction.commit()?;
    Ok(())
}
