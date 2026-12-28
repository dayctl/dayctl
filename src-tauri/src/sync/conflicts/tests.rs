mod deletion;
mod recurring_creation;
mod resolution;
mod unowned_events;

mod fixture;
use fixture::Fixture;

use crate::database::Error;
use crate::events::model::EventInput;
use crate::providers::{DecodedMutation, NewRecurrence, StoredMutation, StoredMutationV1};
use crate::sync::repository::{self, RemoteEvent};
use rusqlite::params;
use uuid::Uuid;

use super::*;

fn queue_recurring_conflict(fixture: &Fixture, operation: &str, owned: bool) -> RemoteEvent {
    let record = fixture.record();
    let provider_event_id = Uuid::parse_str(&fixture.event_id)
        .unwrap()
        .simple()
        .to_string();
    let marker = if owned {
        provider_event_id.as_str()
    } else {
        "another-event"
    };
    let payload = serde_json::json!({
        "id": provider_event_id,
        "etag": "etag-recurrence",
        "status": "confirmed",
        "summary": "Google version",
        "start": {"date": "2026-12-08"},
        "end": {"date": "2026-12-09"},
        "recurrence": ["RRULE:FREQ=WEEKLY"],
        "extendedProperties": {"private": {"dayctlCreate": marker}}
    })
    .to_string();
    let mutation = StoredMutation::encode(StoredMutationV1::Upsert {
        event: EventInput {
            calendar_id: Some(fixture.calendar_id.clone()),
            title: "Local version".to_owned(),
            all_day: true,
            starts_at: "2026-12-07".to_owned(),
            ends_at: "2026-12-08".to_owned(),
            location: None,
            description: None,
        },
        changed: None,
        recurrence: Some(NewRecurrence {
            rules: vec!["RRULE:FREQ=WEEKLY".to_owned()],
            time_zone: "Europe/Prague".to_owned(),
        }),
        series: None,
    })
    .unwrap();
    fixture
        .database
        .with(|connection| {
            connection.execute(
                "UPDATE sync_outbox SET operation = ?2, mutation = ?3, status = 'conflict' WHERE id = ?1",
                rusqlite::params![record.outbox_id, operation, mutation],
            )?;
            connection.execute(
                "UPDATE sync_conflicts SET remote_value = ?2, remote_etag = 'etag-recurrence' WHERE id = ?1",
                rusqlite::params![record.id, payload],
            )?;
            connection.execute(
                "INSERT INTO external_event_links (id, event_id, account_id, calendar_id, provider_event_id, etag, provider_payload)
                 VALUES (?1, ?2, ?3, ?4, ?5, 'etag-recurrence', ?6)
                 ON CONFLICT(event_id) DO UPDATE SET provider_event_id = excluded.provider_event_id,
                 etag = excluded.etag, provider_payload = excluded.provider_payload",
                rusqlite::params![Uuid::new_v4().to_string(), fixture.event_id, record.account_id,
                    fixture.calendar_id, provider_event_id, payload],
            )?;
            Ok(())
        })
        .unwrap();
    RemoteEvent {
        provider_event_id,
        etag: Some("etag-recurrence".to_owned()),
        payload,
        recurrence: Some("RRULE:FREQ=WEEKLY".to_owned()),
        content: Some(EventInput {
            calendar_id: Some(fixture.calendar_id.clone()),
            title: "Google version".to_owned(),
            all_day: true,
            starts_at: "2026-12-08".to_owned(),
            ends_at: "2026-12-09".to_owned(),
            location: None,
            description: None,
        }),
        deleted: false,
        created_at: None,
        updated_at: None,
    }
}
