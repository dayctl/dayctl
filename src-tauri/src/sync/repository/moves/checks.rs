use super::super::OutboxItem;
use crate::database::Result;
use rusqlite::{Connection, params};

pub(super) const SAME_IDENTITY: &str = "json_type(l.provider_payload, '$.iCalUID') = 'text'
     AND length(json_extract(l.provider_payload, '$.iCalUID')) > 0
     AND json_extract(l.provider_payload, '$.iCalUID') = json_extract(?1, '$.iCalUID')";

pub struct MoveCheck {
    link_etag: Option<String>,
    queued_etag: Option<String>,
    has_edits: bool,
    pub destination_writable: bool,
}

impl MoveCheck {
    pub fn would_overwrite(&self, current: Option<&str>) -> bool {
        self.has_edits
            && current != self.link_etag.as_deref()
            && current != self.queued_etag.as_deref()
    }
}

pub fn check_move(
    connection: &Connection,
    item: &OutboxItem,
    destination_calendar_id: &str,
) -> Result<MoveCheck> {
    connection
        .query_row(
            "SELECT (SELECT etag FROM external_event_links WHERE event_id = ?1),
             EXISTS(SELECT 1 FROM sync_outbox WHERE event_id = ?1 AND id != ?2),
                EXISTS(SELECT 1 FROM calendars WHERE id = ?3
                AND account_id = ?4 AND source = 'google'
                AND sync_enabled = 1
                AND access_level IN ('owner', 'writer'))",
            params![
                item.event_id,
                item.id,
                destination_calendar_id,
                item.account_id
            ],
            |row| {
                Ok(MoveCheck {
                    link_etag: row.get(0)?,
                    queued_etag: item.base_etag.clone(),
                    has_edits: row.get(1)?,
                    destination_writable: row.get(2)?,
                })
            },
        )
        .map_err(Into::into)
}

pub fn is_same_event(
    connection: &Connection,
    account_id: &str,
    event_id: &str,
    payload: &str,
) -> Result<bool> {
    connection
        .query_row(
            &format!(
                "SELECT EXISTS(SELECT 1 FROM external_event_links l
                 WHERE l.event_id = ?2 AND l.account_id = ?3 AND {SAME_IDENTITY})"
            ),
            params![payload, event_id, account_id],
            |row| row.get(0),
        )
        .map_err(Into::into)
}
