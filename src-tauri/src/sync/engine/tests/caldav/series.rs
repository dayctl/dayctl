mod conflicts;
mod writes;

use serde_json::json;

use super::*;
use crate::sync::conflicts::ConflictResolution;

const WEEKLY: &str = "RRULE:FREQ=WEEKLY;COUNT=3\r\n";

fn with_override(title: &str) -> String {
    ics("one", "Weekly", WEEKLY).replace(
        "END:VCALENDAR",
        &format!(
            "BEGIN:VEVENT\r\nUID:one\r\nRECURRENCE-ID:20261217T090000Z\r\n\
             DTSTART:20261217T090000Z\r\nDTEND:20261217T100000Z\r\nSUMMARY:{title}\r\n\
             END:VEVENT\r\nEND:VCALENDAR"
        ),
    )
}

fn imported(replies: Vec<Reply>) -> Fixture {
    let body = ics("one", "Weekly", WEEKLY);
    let mut all = full("t1", &[("one.ics", "\"1\"", &body)]);
    all.push(resource("\"1\"", &body));
    all.extend(replies);
    let fixture = fixture(all);
    fixture.sync().unwrap();
    fixture
}

impl Fixture {
    fn occurrences(&self) -> Vec<String> {
        self.database
            .with(|connection| {
                let mut statement = connection
                    .prepare("SELECT id FROM events WHERE deleted_at IS NULL ORDER BY starts_at")?;
                let ids = statement
                    .query_map([], |row| row.get(0))?
                    .collect::<rusqlite::Result<_>>()?;
                Ok(ids)
            })
            .unwrap()
    }

    fn whole_series(&self, id: &str) -> serde_json::Value {
        json!({
            "seriesId": id,
            "originalStart": "2026-12-17T09:00:00.000Z",
            "expectedRevision": "\"1\"",
            "scope": "series",
        })
    }

    fn sent(self, method: &str) -> Vec<(Option<String>, String)> {
        self.server
            .finish()
            .iter()
            .filter(|request| request.line.starts_with(method))
            .map(|request| {
                (
                    request.header("if-match").map(str::to_owned),
                    String::from_utf8(request.body.clone()).unwrap(),
                )
            })
            .collect()
    }
}
