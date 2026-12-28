mod creation;
mod deletion;
mod edits;
mod refusals;

mod fixture;
mod remote;
pub(super) use fixture::Fixture;

use serde_json::json;
use uuid::Uuid;

use crate::events::model::{Event, EventInput};
use crate::events::repository;

pub(super) fn input(calendar: Option<&str>, title: &str, hour: u32) -> EventInput {
    EventInput {
        calendar_id: calendar.map(str::to_owned),
        title: title.to_owned(),
        starts_at: format!("2026-12-14T{hour:02}:00:00.000Z"),
        ends_at: format!("2026-12-14T{:02}:00:00.000Z", hour + 1),
        ..EventInput::default()
    }
}

pub(super) fn remote_id(event: &Event) -> String {
    Uuid::parse_str(&event.id).unwrap().simple().to_string()
}

fn queued_during_send(fixture: &Fixture, change: impl FnOnce()) {
    fixture.execute("UPDATE sync_outbox SET status = 'processing'");
    change();
    fixture.execute("UPDATE sync_outbox SET status = 'pending'");
}
