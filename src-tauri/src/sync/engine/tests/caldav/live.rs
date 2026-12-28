mod events;
mod series;
mod server;
mod server_changes;
mod session;

use serde_json::json;

use super::*;
use crate::sync::conflicts::ConflictResolution;
use server::Live;
use session::Session;

fn input(calendar_id: &str, title: &str, hour: u32) -> EventInput {
    EventInput {
        calendar_id: Some(calendar_id.to_owned()),
        title: title.to_owned(),
        all_day: false,
        starts_at: format!("2026-12-17T{hour:02}:00:00.000Z"),
        ends_at: format!("2026-12-17T{:02}:00:00.000Z", hour + 1),
        location: None,
        description: None,
    }
}

#[test]
#[ignore = "needs a disposable CalDAV server; see docs/development.md"]
fn a_real_server_supports_the_whole_account_lifecycle() {
    let session = Session::start();

    events::plain_events(&session);
    series::recurring_events(&session);
    series::series_edits(&session);
    events::conflict(&session);
    series::conversions(&session);
    server_changes::foreign_properties(&session);
    server_changes::discovery(&session);
    server_changes::outage(&session);
}
