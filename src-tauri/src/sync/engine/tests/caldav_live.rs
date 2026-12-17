use serde_json::json;

use super::*;
use crate::providers::caldav::{DavRequest, PutCondition};
use crate::sync::conflicts::ConflictResolution;

struct Live {
    server: String,
    root: Vec<u8>,
}

impl Live {
    fn from_environment() -> Self {
        let value = |name| std::env::var(name).expect(name);

        Self {
            server: value("YELLOWEY_CALDAV_URL"),
            root: std::fs::read(value("YELLOWEY_CALDAV_CA")).unwrap(),
        }
    }

    fn transport(&self) -> CalDavTransport {
        CalDavTransport::trusting(&self.server, self.root.clone()).unwrap()
    }

    fn url(&self, path: &str) -> reqwest::Url {
        self.transport().endpoint().resolve(path).unwrap()
    }

    fn get(&self, name: &str) -> String {
        let url = self.url(&format!("/user/live/{name}"));
        let response = self
            .transport()
            .execute(&url, "user", "pass", DavRequest::Get)
            .unwrap();
        String::from_utf8(response.body).unwrap()
    }

    fn create_calendar(&self, name: &str) {
        let body = format!(
            "<c:mkcalendar xmlns:d=\"DAV:\" xmlns:c=\"urn:ietf:params:xml:ns:caldav\"><d:set><d:prop>\
             <d:displayname>{name}</d:displayname></d:prop></d:set></c:mkcalendar>"
        );
        let status = std::process::Command::new("curl")
            .args([
                "--silent",
                "--fail",
                "--user",
                "user:pass",
                "--request",
                "MKCALENDAR",
            ])
            .arg("--cacert")
            .arg(std::env::var("YELLOWEY_CALDAV_CA_PEM").expect("YELLOWEY_CALDAV_CA_PEM"))
            .args(["--header", "Content-Type: application/xml", "--data", &body])
            .arg(self.url(&format!("/user/{name}/")).as_str())
            .status()
            .unwrap();
        assert!(status.success(), "MKCALENDAR {name}");
    }

    fn signal(&self, signal: &str) {
        let pid = std::env::var("YELLOWEY_CALDAV_SERVER_PID").expect("YELLOWEY_CALDAV_SERVER_PID");
        let status = std::process::Command::new("kill")
            .args([signal, &pid])
            .status()
            .unwrap();
        assert!(status.success());
    }

    fn put(&self, name: &str, ical: &str) {
        let response = self
            .transport()
            .execute(
                &self.url(&format!("/user/live/{name}")),
                "user",
                "pass",
                DavRequest::Put {
                    ical,
                    condition: PutCondition::Create,
                },
            )
            .unwrap();
        assert!(response.is_success(), "PUT {}", response.status);
    }

    fn remove(&self, name: &str) {
        let url = self.url(&format!("/user/live/{name}"));
        let transport = self.transport();
        let etag = transport
            .execute(&url, "user", "pass", DavRequest::Get)
            .unwrap()
            .etag()
            .unwrap()
            .to_owned();
        let response = transport
            .execute(&url, "user", "pass", DavRequest::Delete { etag: &etag })
            .unwrap();
        assert!(response.is_success(), "DELETE {}", response.status);
    }
}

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
    let live = Live::from_environment();
    let calendars = discover(&live.transport(), "user", "pass").unwrap();
    let writable = calendars
        .iter()
        .find(|calendar| calendar.name == "Live")
        .unwrap();
    assert_eq!(writable.access_level.as_db(), "writer");
    let shared = calendars.iter().any(|calendar| calendar.name == "Shared");
    assert!(!shared, "another principal's calendar is not in this home");
    assert!(discover(&live.transport(), "user", "wrong").is_err());

    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let (account_id, calendar_id) = add_caldav_calendar(&database, "https://dav.example");
    database
        .with(|connection| {
            connection.execute(
                "UPDATE calendars SET provider_calendar_id = ?2 WHERE id = ?1",
                rusqlite::params![calendar_id, writable.provider_calendar_id],
            )?;
            connection.execute(
                "UPDATE accounts SET provider_subject = 'user' WHERE id = ?1",
                [&account_id],
            )?;
            Ok(())
        })
        .unwrap();
    let provider = CalDavProvider {
        loopback: Some(live.transport()),
        rediscover: true,
    };
    let engine = SyncEngine::with_resolver(database.clone(), Arc::new(Resolver(provider)));
    let sync = |label: &str| {
        let report = engine
            .sync_account_with_credential(&account_id, "pass")
            .unwrap();
        assert_eq!(report.outcome, SyncOutcome::Successful, "{label}");
    };
    let rows = |query: &str| -> Vec<String> {
        database
            .with(|connection| {
                let mut statement = connection.prepare(query)?;
                let rows = statement
                    .query_map([], |row| row.get(0))?
                    .collect::<rusqlite::Result<_>>()?;
                Ok(rows)
            })
            .unwrap_or_else(|error| panic!("{query}: {error:?}"))
    };
    let titles =
        || rows("SELECT title FROM events WHERE deleted_at IS NULL ORDER BY starts_at, title");
    let ids = || rows("SELECT id FROM events WHERE deleted_at IS NULL ORDER BY starts_at, title");
    let settled = |label: &str| {
        assert!(rows("SELECT status FROM sync_outbox").is_empty(), "{label}");
        assert!(rows("SELECT id FROM sync_conflicts").is_empty(), "{label}");
    };

    sync("initial");
    assert!(titles().is_empty());

    database
        .with(|connection| {
            crate::events::repository::create(connection, input(&calendar_id, "Created", 9))
        })
        .unwrap();
    sync("create");
    sync("after create");
    settled("create");
    assert_eq!(titles(), ["Created"]);

    let id = ids().remove(0);
    database
        .with(|connection| {
            crate::events::repository::update(connection, &id, input(&calendar_id, "Edited", 11))
        })
        .unwrap();
    sync("update");
    settled("update");

    live.put(
        "external.ics",
        "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//EN\r\nBEGIN:VEVENT\r\nUID:external\r\n\
         DTSTAMP:20261201T000000Z\r\nDTSTART:20261217T150000Z\r\nDTEND:20261217T160000Z\r\n\
         SUMMARY:External\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n",
    );
    sync("incremental add");
    assert_eq!(titles(), ["Edited", "External"]);
    live.remove("external.ics");
    sync("incremental delete");
    assert_eq!(titles(), ["Edited"]);

    let id = ids().remove(0);
    database
        .with(|connection| crate::events::repository::delete(connection, &id))
        .unwrap();
    sync("delete");
    settled("delete");
    assert!(titles().is_empty());

    let request = json!({
        "calendarId": calendar_id, "title": "Daily", "allDay": false,
        "startsAt": "2026-12-17T08:00:00.000Z", "endsAt": "2026-12-17T09:00:00.000Z",
        "timeZone": "Europe/Prague",
        "recurrence": { "frequency": "daily", "interval": 1, "end": { "kind": "afterCount", "count": 3 } },
    });
    database
        .with(|connection| {
            let request = serde_json::from_value(request).unwrap();
            crate::events::series_request::create(connection, &request)
        })
        .unwrap();
    sync("create series");
    sync("after series");
    settled("create series");
    assert_eq!(titles(), ["Daily", "Daily", "Daily"]);

    let occurrences = ids();
    database
        .with(|connection| {
            let mut changed = input(&calendar_id, "Moved", 13);
            changed.starts_at = "2026-12-18T13:00:00.000Z".to_owned();
            changed.ends_at = "2026-12-18T14:00:00.000Z".to_owned();
            crate::events::repository::update(connection, &occurrences[1], changed)?;
            crate::events::repository::delete(connection, &occurrences[2])
        })
        .unwrap();
    sync("occurrences");
    sync("after occurrences");
    settled("occurrences");
    assert_eq!(titles(), ["Daily", "Moved"]);

    let id = ids().remove(0);
    let revision = rows("SELECT etag FROM external_event_links l JOIN events e ON e.id = l.event_id WHERE e.deleted_at IS NULL ORDER BY e.starts_at").remove(0);
    database
        .with(|connection| {
            let request = serde_json::from_value(json!({
                "seriesId": id, "originalStart": "2026-12-17T08:00:00.000Z",
                "expectedRevision": revision, "scope": "series", "timeZone": "Europe/Prague",
                "event": { "title": "Standup", "allDay": false,
                  "startsAt": "2026-12-17T10:00:00.000Z", "endsAt": "2026-12-17T11:00:00.000Z" },
            }))
            .unwrap();
            crate::events::series_edit_request::update(connection, &request)
        })
        .unwrap();
    sync("edit series");
    sync("after edit series");
    settled("edit series");
    assert_eq!(titles(), ["Standup", "Moved"]);

    let id = ids().remove(0);
    let revision = rows("SELECT etag FROM external_event_links l JOIN events e ON e.id = l.event_id WHERE e.deleted_at IS NULL ORDER BY e.starts_at").remove(0);
    database
        .with(|connection| {
            let request = serde_json::from_value(json!({
                "seriesId": id, "originalStart": "2026-12-17T10:00:00.000Z",
                "expectedRevision": revision, "scope": "series",
            }))
            .unwrap();
            crate::events::series_edit_request::delete(connection, &request)
        })
        .unwrap();
    sync("delete series");
    sync("after delete series");
    settled("delete series");
    assert!(titles().is_empty());

    database
        .with(|connection| {
            crate::events::repository::create(connection, input(&calendar_id, "Shared state", 9))
        })
        .unwrap();
    sync("seed conflict");
    sync("after seed");
    let name = rows("SELECT provider_event_id FROM external_event_links l JOIN events e ON e.id = l.event_id WHERE e.deleted_at IS NULL").remove(0);
    live.remove(&name);
    live.put(
        &name,
        &format!(
            "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//EN\r\nBEGIN:VEVENT\r\nUID:{}\r\n\
             DTSTAMP:20261201T000000Z\r\nDTSTART:20261217T090000Z\r\nDTEND:20261217T100000Z\r\n\
             SUMMARY:Remote\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n",
            name.trim_end_matches("_yellowey.ics")
        ),
    );
    let id = ids().remove(0);
    database
        .with(|connection| {
            crate::events::repository::update(connection, &id, input(&calendar_id, "Local", 9))
        })
        .unwrap();
    let _ = engine.sync_account_with_credential(&account_id, "pass");
    let conflict = engine.list_conflicts(None).unwrap().remove(0);
    engine
        .resolve_with_credential(
            &conflict.summary.id,
            &conflict.summary.revision,
            ConflictResolution::KeepLocal,
            "pass",
        )
        .unwrap();
    sync("resolved");
    sync("after resolved");
    settled("resolved");
    assert_eq!(titles(), ["Local"]);

    let repeat = |title: &str| {
        json!({
            "calendarId": calendar_id, "title": title, "allDay": false,
            "startsAt": "2026-12-17T09:00:00.000Z", "endsAt": "2026-12-17T10:00:00.000Z",
            "timeZone": "Europe/Prague",
            "recurrence": { "frequency": "weekly", "interval": 1, "end": { "kind": "afterCount", "count": 2 } },
        })
    };
    let id = ids().remove(0);
    database
        .with(|connection| {
            let request = serde_json::from_value(repeat("Local")).unwrap();
            crate::events::series_request::repeat(connection, &id, &request)
        })
        .unwrap();
    sync("convert to series");
    sync("after convert");
    settled("convert");
    assert_eq!(titles(), ["Local", "Local"]);

    let series = database
        .with(|connection| {
            let request = serde_json::from_value(repeat("Unsent")).unwrap();
            crate::events::series_request::create(connection, &request)
        })
        .unwrap();
    database
        .with(|connection| {
            let request = serde_json::from_value(json!({
                "seriesId": series.series_id, "originalStart": "20261224T100000",
                "expectedRevision": "", "scope": "occurrence", "timeZone": "Europe/Prague",
                "event": { "title": "Early", "allDay": false,
                  "startsAt": "2026-12-24T07:00:00.000Z", "endsAt": "2026-12-24T08:00:00.000Z" },
            }))
            .unwrap();
            crate::events::series_edit_request::update(connection, &request)
        })
        .unwrap();
    sync("unsent series");
    sync("after unsent series");
    settled("unsent series");
    assert_eq!(titles(), ["Local", "Unsent", "Early", "Local"]);

    live.put(
        "rich.ics",
        "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//EN\r\nBEGIN:VEVENT\r\nUID:rich\r\n\
         DTSTAMP:20261201T000000Z\r\nDTSTART:20261218T150000Z\r\nDTEND:20261218T160000Z\r\n\
         RRULE:FREQ=DAILY;COUNT=2\r\nSUMMARY:Rich\r\nX-KEEP:yes\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\n\
         DESCRIPTION:Alarm\r\nTRIGGER:-PT15M\r\nEND:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n",
    );
    sync("rich series");
    let rich = rows(
        "SELECT id FROM events WHERE title = 'Rich' AND deleted_at IS NULL ORDER BY starts_at",
    )
    .remove(0);
    database
        .with(|connection| {
            let mut changed = input(&calendar_id, "Rich once", 15);
            changed.starts_at = "2026-12-18T15:00:00.000Z".to_owned();
            changed.ends_at = "2026-12-18T16:00:00.000Z".to_owned();
            crate::events::repository::update(connection, &rich, changed)
        })
        .unwrap();
    sync("edit rich occurrence");
    let stored = live.get("rich.ics");
    for kept in [
        "X-KEEP:yes",
        "TRIGGER:-PT15M",
        "SUMMARY:Rich once",
        "RECURRENCE-ID:20261218T150000Z",
    ] {
        assert!(stored.contains(kept), "{kept}");
    }

    live.create_calendar("later");
    let report = engine
        .sync_account_with_credential(&account_id, "pass")
        .unwrap();
    assert!(report.changed, "rediscovery");
    let access = |name: &str| {
        rows(&format!(
            "SELECT access_level FROM calendars WHERE name = '{name}'"
        ))
        .remove(0)
    };
    assert_eq!(access("later"), "writer");
    assert_eq!(access("Locked"), "reader");
    let locked = rows("SELECT id FROM calendars WHERE name = 'Locked'").remove(0);
    assert!(
        database
            .with(|connection| {
                crate::events::repository::create(connection, input(&locked, "Refused", 9))
            })
            .is_err()
    );

    live.signal("-STOP");
    database
        .with(|connection| {
            crate::events::repository::create(connection, input(&calendar_id, "Offline", 20))
        })
        .unwrap();
    let report = engine.sync_account_with_credential(&account_id, "pass");
    live.signal("-CONT");
    assert!(report.is_ok_and(|report| report.outcome != SyncOutcome::Successful));
    assert!(!rows("SELECT status FROM sync_outbox").is_empty());
    engine.retry_failed(&account_id).unwrap();
    database
        .with(|connection| {
            connection.execute_batch(
                "UPDATE sync_outbox SET retry_after = NULL; UPDATE calendar_sync_state SET retry_after = NULL;",
            )?;
            Ok(())
        })
        .unwrap();
    sync("after outage");
    sync("after outage again");
    settled("outage");
    assert_eq!(
        titles().iter().filter(|title| *title == "Offline").count(),
        1
    );
}
