mod freshness;
use freshness::state;
pub(crate) use freshness::unchanged;

mod model;
mod pending;
pub use model::{Attendee, Invitation, StoredResponse};
use model::{described, meeting_url, person};
pub(crate) use pending::{pending, settle};

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::Value;
use time::OffsetDateTime;

use super::validation::{format_timestamp, validate_id};
use crate::database::{Error, Result};
use crate::providers::{InvitationResponse, ProviderId};

struct Link {
    provider: ProviderId,
    calendar_id: String,
    provider_event_id: String,
    payload: Value,
    writable: bool,
    addresses: Vec<String>,
}

fn link(connection: &Connection, event_id: &str) -> Result<Option<Link>> {
    let found = connection
        .query_row(
            "SELECT c.source, l.calendar_id, l.provider_event_id, l.provider_payload,
               c.access_level IN ('owner', 'writer') AND c.sync_enabled = 1,
               COALESCE((SELECT p.scheduling_addresses FROM account_permissions p
                 WHERE p.account_id = l.account_id), '[]')
             FROM external_event_links l JOIN calendars c ON c.id = l.calendar_id
             WHERE l.event_id = ?1",
            [event_id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get::<_, String>(3)?,
                    row.get(4)?,
                    row.get::<_, String>(5)?,
                ))
            },
        )
        .optional()?;
    let Some((provider, calendar_id, provider_event_id, payload, writable, addresses)) = found
    else {
        return Ok(None);
    };
    Ok(Some(Link {
        provider,
        calendar_id,
        provider_event_id,
        payload: serde_json::from_str(&payload).unwrap_or(Value::Null),
        writable,
        addresses: serde_json::from_str(&addresses).unwrap_or_default(),
    }))
}

pub fn get(connection: &mut Connection, event_id: &str) -> Result<Option<Invitation>> {
    validate_id(event_id)?;
    let Some(link) = link(connection, event_id)? else {
        return Ok(None);
    };
    let payload = described(connection, &link)?;
    let attendees: Vec<Attendee> = payload["attendees"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|attendee| attendee["resource"] != true)
        .map(|attendee| Attendee {
            person: person(attendee),
            response: attendee["responseStatus"]
                .as_str()
                .unwrap_or("needsAction")
                .to_owned(),
            optional: attendee["optional"] == true,
        })
        .collect();
    let meeting_url = meeting_url(&payload);
    if attendees.is_empty() && meeting_url.is_none() {
        return Ok(None);
    }
    let organizer = payload["organizer"]
        .is_object()
        .then(|| person(&payload["organizer"]));
    let organized = organizer.as_ref().is_some_and(|organizer| organizer.me);
    let response = payload["selfResponse"]
        .as_str()
        .map(str::to_owned)
        .or_else(|| {
            attendees
                .iter()
                .find(|attendee| attendee.person.me)
                .map(|attendee| attendee.response.clone())
        });
    let stored = connection
        .query_row(
            "SELECT response, status FROM event_responses WHERE event_id = ?1",
            [event_id],
            |row| Ok((row.get::<_, String>(0)?, row.get(1)?)),
        )
        .optional()?
        .and_then(|(response, status)| {
            Some(StoredResponse {
                response: InvitationResponse::from_db(&response)?,
                status,
            })
        });
    Ok(Some(Invitation {
        can_respond: response.is_some()
            && !organized
            && organizer.is_some()
            && link.writable
            && link.provider.capabilities().respond_to_invitations
            && payload["serverReplies"] != false,
        notification_optional: link.provider != ProviderId::Caldav,
        repeats: link.payload["recurringEventId"].is_string(),
        organizer,
        attendees,
        meeting_url,
        response,
        stored,
    }))
}

pub fn respond(
    connection: &mut Connection,
    event_id: &str,
    response: InvitationResponse,
    notify: bool,
    whole_series: bool,
) -> Result<Invitation> {
    let invitation = get(connection, event_id)?.ok_or(Error::NotFound)?;
    if !invitation.can_respond {
        return Err(Error::Invalid(
            "This invitation can only be answered in the calendar it comes from.",
        ));
    }
    let link = link(connection, event_id)?.ok_or(Error::NotFound)?;
    if whole_series && !invitation.repeats {
        return Err(Error::Invalid("This event does not repeat."));
    }
    if !whole_series && invitation.repeats && link.provider.shares_resources() {
        return Err(Error::Invalid(
            "This calendar can only answer for the whole series.",
        ));
    }
    connection.execute(
        "INSERT INTO event_responses
           (event_id, whole_series, response, notify, base_payload, status, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 'pending', ?6)
         ON CONFLICT(event_id) DO UPDATE SET whole_series = excluded.whole_series,
           response = excluded.response, notify = excluded.notify,
           base_payload = excluded.base_payload, status = 'pending',
           created_at = excluded.created_at",
        params![
            event_id,
            whole_series,
            response.as_str(),
            notify || !invitation.notification_optional,
            state(connection, event_id)?.to_string(),
            format_timestamp(OffsetDateTime::now_utc())
        ],
    )?;
    get(connection, event_id)?.ok_or(Error::NotFound)
}

pub fn withdraw(connection: &mut Connection, event_id: &str) -> Result<()> {
    validate_id(event_id)?;
    connection.execute(
        "DELETE FROM event_responses WHERE event_id = ?1",
        [event_id],
    )?;
    Ok(())
}
