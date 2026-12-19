use rusqlite::{Connection, OptionalExtension, params};
use uuid::Uuid;

use super::details::details;
use super::model::{ConflictDetails, ConflictRecord};
use crate::database::{Error, Result};
use crate::providers::ProviderResolver;

pub(crate) fn list(
    connection: &Connection,
    account_id: Option<&str>,
    providers: &dyn ProviderResolver,
) -> Result<Vec<ConflictDetails>> {
    if account_id.is_some_and(|id| id.is_empty() || id.len() > 64) {
        return Err(Error::Invalid("Invalid account identifier."));
    }
    let records = query_records(connection, account_id)?;
    records
        .into_iter()
        .map(|record| details(connection, record, providers))
        .collect()
}

pub(crate) fn get(
    connection: &Connection,
    id: &str,
    providers: &dyn ProviderResolver,
) -> Result<ConflictDetails> {
    validate_id(id)?;
    let record = query_record(connection, id)?.ok_or(Error::NotFound)?;
    details(connection, record, providers)
}

pub(crate) fn load_for_resolution(
    connection: &Connection,
    id: &str,
    revision: &str,
) -> Result<ConflictRecord> {
    validate_id(id)?;
    if revision.is_empty() || revision.len() > 64 {
        return Err(Error::Invalid("Invalid conflict revision."));
    }
    let record = query_record(connection, id)?.ok_or(Error::NotFound)?;
    if record.revision != revision {
        return Err(Error::Conflict);
    }
    if record.resolution_status == "queued" {
        return Err(Error::Busy);
    }
    Ok(record)
}

fn validate_id(id: &str) -> Result<()> {
    if Uuid::parse_str(id).is_err() {
        return Err(Error::Invalid("Invalid conflict identifier."));
    }
    Ok(())
}

fn query_records(connection: &Connection, account_id: Option<&str>) -> Result<Vec<ConflictRecord>> {
    let mut statement = connection.prepare(QUERY)?;
    statement
        .query_map(params![account_id, None::<&str>], read_record)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(Into::into)
}

pub(crate) fn query_record(connection: &Connection, id: &str) -> Result<Option<ConflictRecord>> {
    connection
        .query_row(QUERY, params![Some(""), Some(id)], read_record)
        .optional()
        .map_err(Into::into)
}

const QUERY: &str = "SELECT f.id, f.account_id, f.calendar_id, f.event_id, f.revision,
 e.updated_at, f.remote_etag, f.remote_value, c.provider_calendar_id,
 c.access_level, a.status, l.provider_event_id,
 (SELECT o.id FROM sync_outbox o WHERE o.account_id = f.account_id AND o.calendar_id = f.calendar_id
  AND o.event_id = f.event_id AND json_extract(o.mutation, '$.mutation.kind') IS NOT 'move'
  ORDER BY o.created_at LIMIT 1), a.email, c.name, f.resolution_status
 , c.source
 FROM sync_conflicts f JOIN events e ON e.id = f.event_id
 JOIN calendars c ON c.id = f.calendar_id JOIN accounts a ON a.id = f.account_id
 LEFT JOIN external_event_links l ON l.event_id = f.event_id
 WHERE (?1 IS NULL OR ?1 = '' OR f.account_id = ?1) AND (?2 IS NULL OR f.id = ?2)
 ORDER BY f.updated_at DESC LIMIT 500";

fn read_record(row: &rusqlite::Row<'_>) -> rusqlite::Result<ConflictRecord> {
    Ok(ConflictRecord {
        id: row.get(0)?,
        account_id: row.get(1)?,
        calendar_id: row.get(2)?,
        event_id: row.get(3)?,
        revision: row.get(4)?,
        event_updated_at: row.get(5)?,
        remote_etag: row.get(6)?,
        remote_value: row.get(7)?,
        provider_calendar_id: row.get(8)?,
        access_level: row.get(9)?,
        account_status: row.get(10)?,
        provider_event_id: row.get(11)?,
        outbox_id: row.get(12)?,
        resolution_status: row.get(15)?,
        provider: row.get(16)?,
    })
}
