use super::super::EVENT;
use crate::providers::google::GoogleApi;
use serde_json::json;
use std::sync::{Arc, Mutex};
use tiny_http::Method;

pub type Replies = Arc<Mutex<Vec<(&'static str, String, u16, String)>>>;

pub fn remote(uid: &str) -> serde_json::Value {
    json!({"kind": "calendar#event", "id": EVENT, "iCalUID": uid, "etag": "\"moved\"",
        "status": "confirmed", "eventType": "default", "summary": "Planning",
        "creator": {"email": "p@example.com"}, "organizer": {"email": "to", "self": true},
        "start": {"dateTime": "2026-12-14T09:00:00Z", "timeZone": "Europe/Prague"},
        "end": {"dateTime": "2026-12-14T10:00:00Z", "timeZone": "Europe/Prague"}})
}

pub fn answer(method: &Method, path: &str, move_status: u16) -> (u16, String) {
    let listing = |items: serde_json::Value| json!({"items": items, "nextSyncToken": "t"});
    let event = |calendar: &str| format!("/calendars/{calendar}/events/{EVENT}");
    let is_event = |calendar: &str| path.ends_with(&event(calendar));
    if *method == Method::Post && path.ends_with(&format!("{}/move", event("from"))) {
        (move_status, remote("uid").to_string())
    } else if (*method == Method::Patch || *method == Method::Get)
        && (is_event("from") || is_event("to"))
    {
        (200, remote("uid").to_string())
    } else if *method == Method::Get && path.ends_with("/calendars/to/events") {
        (200, listing(json!([remote("uid")])).to_string())
    } else if *method == Method::Get && path.ends_with("/calendars/from/events") {
        (
            200,
            listing(json!([{"id": EVENT, "status": "cancelled"}])).to_string(),
        )
    } else if *method == Method::Get && path.ends_with("/calendars/third/events") {
        (200, listing(json!([])).to_string())
    } else {
        (400, "{}".to_owned())
    }
}

pub fn google_api(address: &str) -> GoogleApi {
    GoogleApi::with_base_url(address, false).unwrap()
}
