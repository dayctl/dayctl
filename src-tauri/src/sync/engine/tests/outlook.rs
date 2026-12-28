mod reading;
mod writes;

mod fixture;
mod graph;
use fixture::fixture;
use graph::Answer;

use std::sync::Mutex;

use chrono::{TimeDelta, Utc};
use serde_json::Value;

use super::*;
use crate::providers::outlook::{GraphApi, OutlookProvider};

struct Resolver(OutlookProvider);

impl ProviderResolver for Resolver {
    fn resolve(
        &self,
        _identity: &ProviderAccountIdentity,
    ) -> Result<&dyn CalendarProvider, ProviderError> {
        Ok(&self.0)
    }
}

fn at(offset: i64, hour: u32) -> String {
    (Utc::now() + TimeDelta::days(offset))
        .format(&format!("%Y-%m-%dT{hour:02}:00:00.0000000"))
        .to_string()
}

fn moment(offset: i64, hour: u32) -> Value {
    json!({ "dateTime": at(offset, hour), "timeZone": "UTC" })
}

fn plain(id: &str, title: &str, etag: &str) -> Value {
    json!({ "id": id, "type": "singleInstance", "subject": title, "@odata.etag": etag,
        "start": moment(1, 9), "end": moment(1, 10), "isOrganizer": true, "attendees": [],
        "body": { "contentType": "text", "content": "Notes\r\n" },
        "isReminderOn": true, "reminderMinutesBeforeStart": 15 })
}

fn master(title: &str) -> Value {
    json!({ "id": "series", "type": "seriesMaster", "subject": title, "@odata.etag": "m1",
        "originalStartTimeZone": "W. Europe Standard Time",
        "start": moment(1, 12), "end": moment(1, 13), "isOrganizer": false,
        "organizer": { "emailAddress": { "name": "Ada", "address": "ada@example.test" } },
        "attendees": [{ "type": "required", "status": { "response": "tentativelyAccepted" },
            "emailAddress": { "name": "Me", "address": "user@example.test" } }],
        "responseStatus": { "response": "tentativelyAccepted" },
        "onlineMeeting": { "joinUrl": "https://teams.example.test/join" },
        "recurrence": { "pattern": { "type": "daily", "interval": 1 },
            "range": { "type": "noEnd", "recurrenceTimeZone": "W. Europe Standard Time" } } })
}

fn slim(id: &str, offset: i64) -> Value {
    json!({ "id": id, "type": "occurrence", "seriesMasterId": "series",
        "start": moment(offset, 12), "end": moment(offset, 13) })
}

fn calendars() -> Answer {
    (
        200,
        json!({ "value": [
            { "id": "remote-calendar", "name": "Calendar", "canEdit": true, "canShare": true, "hexColor": "" },
            { "id": "shared", "name": "Team", "canEdit": false, "canShare": false, "hexColor": "#336699" },
        ] }),
    )
}

fn empty(link: &str) -> Answer {
    (200, json!({ "value": [], "@odata.deltaLink": link }))
}
