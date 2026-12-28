use super::super::model::EventInput;
use super::freshness::{essence, state, unchanged};
use super::link;
use crate::database::{Error, Result};
use crate::providers::{InvitationReply, InvitationResponse};
use rusqlite::Connection;
use serde_json::Value;

pub struct PendingResponse {
    pub event_id: String,
    pub provider_event_id: String,
    pub whole_series: bool,
    pub base: Value,
    pub current: Value,
    pub reply: InvitationReply,
}

impl PendingResponse {
    pub fn matches(&self, content: &EventInput) -> bool {
        unchanged(&self.base, &essence(content, Value::Null))
    }
}

pub fn pending(connection: &Connection, calendar_id: &str) -> Result<Vec<PendingResponse>> {
    let mut statement = connection.prepare(
        "SELECT r.event_id, r.whole_series, r.response, r.notify, r.base_payload
         FROM event_responses r JOIN external_event_links l ON l.event_id = r.event_id
         WHERE l.calendar_id = ?1 AND r.status = 'pending' ORDER BY r.created_at",
    )?;
    let rows = statement
        .query_map([calendar_id], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, bool>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, bool>(3)?,
                row.get::<_, String>(4)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut found = Vec::with_capacity(rows.len());
    for (event_id, whole_series, response, notify, base) in rows {
        let link = link(connection, &event_id)?.ok_or(Error::NotFound)?;
        let series = link.payload["recurringEventId"].as_str();
        found.push(PendingResponse {
            provider_event_id: match series.filter(|_| whole_series) {
                Some(series) => series.to_owned(),
                None => link.provider_event_id,
            },
            whole_series,
            base: serde_json::from_str(&base).unwrap_or(Value::Null),
            current: state(connection, &event_id)?,
            reply: InvitationReply {
                response: InvitationResponse::from_db(&response).ok_or(Error::Storage)?,
                notify,
                addresses: link.addresses,
            },
            event_id,
        });
    }
    Ok(found)
}

pub fn settle(connection: &Connection, event_id: &str, status: Option<&str>) -> Result<()> {
    match status {
        Some(status) => connection.execute(
            "UPDATE event_responses SET status = ?2 WHERE event_id = ?1",
            [event_id, status],
        )?,
        None => connection.execute(
            "DELETE FROM event_responses WHERE event_id = ?1",
            [event_id],
        )?,
    };
    Ok(())
}
