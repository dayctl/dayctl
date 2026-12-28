mod authentication;
mod recovery;
mod refusals;

use serde_json::json;

use super::engine::SyncEngine;
use super::google_move_tests::{EVENT, EVENTS, Fixture, LINK, fixture, remote};
use crate::database::Database;

const OPEN_CONFLICTS: &str = "SELECT count(*) FROM sync_conflicts WHERE resolution_status = 'open'";
const FAILED: &str = "SELECT count(*) FROM sync_outbox WHERE status = 'failed'";

fn blocked_by_the_previous_build(current_etag: &str) -> Fixture {
    let fixture = fixture(200, LINK);
    fixture.request_move().unwrap();
    fixture.save("Renamed", &fixture.destination).unwrap();
    fixture.execute(
        "UPDATE sync_outbox SET status = 'conflict', base_etag = NULL
         WHERE json_extract(mutation, '$.mutation.kind') = 'move';
         INSERT INTO sync_conflicts (id, account_id, calendar_id, event_id, local_value,
         remote_value, remote_etag, created_at, updated_at)
         SELECT '00000000-0000-0000-0000-000000000001', account_id, calendar_id, event_id,
         '{}', '{}', 'one', 'now', 'now' FROM sync_outbox LIMIT 1",
    );
    let mut current = remote("uid");
    current["etag"] = json!(current_etag);
    fixture.reply(
        "GET",
        &format!("/calendars/from/events/{EVENT}"),
        200,
        &current.to_string(),
    );
    fixture
}

fn recover(fixture: &Fixture) {
    fixture.sync();
    fixture.sync();
}

fn writes(fixture: &Fixture) -> Vec<(String, String)> {
    fixture
        .seen
        .lock()
        .unwrap()
        .iter()
        .filter(|(method, _)| method != "GET")
        .cloned()
        .collect()
}

fn gone(fixture: &Fixture, calendar: &str) {
    fixture.reply(
        "GET",
        &format!("/calendars/{calendar}/events/{EVENT}"),
        404,
        "{}",
    );
}
