mod fixture;
use fixture::fixture;

use super::*;
use crate::database::Result as Stored;
use crate::providers::caldav::test_server::Reply;

fn day(offset: i64) -> String {
    (chrono::Utc::now() + chrono::TimeDelta::days(offset))
        .format("%Y%m%d")
        .to_string()
}

fn single(uid: &str, title: &str) -> String {
    format!(
        "BEGIN:VEVENT\r\nUID:{uid}\r\nDTSTART:{}T090000Z\r\nDURATION:PT1H\r\nSUMMARY:{title}\r\nEND:VEVENT\r\n",
        day(1)
    )
}

fn series(uid: &str) -> String {
    format!(
        "BEGIN:VEVENT\r\nUID:{uid}\r\nDTSTART;TZID=W. Europe Standard Time:{}T090000\r\nDURATION:PT1H\r\n\
         RRULE:FREQ=DAILY;COUNT=4\r\nEXDATE;TZID=W. Europe Standard Time:{}T090000\r\nSUMMARY:Daily\r\nEND:VEVENT\r\n\
         BEGIN:VEVENT\r\nUID:{uid}\r\nRECURRENCE-ID;TZID=W. Europe Standard Time:{}T090000\r\n\
         DTSTART;TZID=W. Europe Standard Time:{}T110000\r\nDURATION:PT1H\r\nSUMMARY:Moved\r\nEND:VEVENT\r\n",
        day(1),
        day(2),
        day(3),
        day(3)
    )
}

fn feed(body: &str) -> Reply {
    Reply::new(
        "200 OK",
        "Content-Type: text/calendar\r\nETag: W/\"v1\"\r\n",
        format!("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n{body}END:VCALENDAR\r\n").as_bytes(),
    )
}

#[test]
fn a_subscription_follows_its_feed_and_stays_read_only() {
    let first = format!("{}{}", single("a", "Alpha"), series("s"));
    let second = format!("{}{}", single("a", "Alpha 2"), single("b", "Beta"));
    let fixture = fixture(
        vec![
            feed(&first),
            Reply::status("304 Not Modified"),
            feed(&second),
        ],
        true,
    );

    assert_eq!(fixture.sync().outcome, SyncOutcome::Successful);
    assert_eq!(fixture.titles(), ["Alpha", "Daily", "Daily", "Moved"]);
    let master = fixture.text("SELECT payload FROM series_masters").unwrap();
    assert!(master.contains("RRULE:FREQ=DAILY;COUNT=4") && master.contains("Europe/Berlin"));

    let event = fixture
        .database
        .with(crate::events::repository::list)
        .unwrap()
        .remove(0);
    let refused: Stored<_> = fixture.database.with(|connection| {
        crate::events::repository::update(connection, &event.id, event.content.clone())
    });
    assert!(refused.is_err());
    let refused = fixture
        .database
        .with(|connection| crate::events::repository::delete(connection, &event.id));
    assert!(refused.is_err());

    assert_eq!(fixture.sync().updated, 0);
    assert_eq!(fixture.titles().len(), 4);
    fixture.sync();
    assert_eq!(fixture.titles(), ["Alpha 2", "Beta"]);

    let stored = fixture
        .text("SELECT group_concat(sync_token) FROM calendar_sync_state")
        .unwrap();
    assert!(!stored.contains("hidden"));
    let requests = fixture.server.finish();
    assert_eq!(requests[1].header("If-None-Match"), Some("W/\"v1\""));
}

#[test]
fn a_failed_or_damaged_download_keeps_the_last_events() {
    let good = single("a", "Alpha");
    let body = format!("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n{good}");
    let fixture = fixture(
        vec![
            feed(&good),
            Reply::status("500 Internal Server Error"),
            Reply::status("404 Not Found"),
            Reply::new("200 OK", "", b"<html>Sign in</html>"),
            Reply::new("200 OK", "", body.as_bytes()),
            Reply::raw(format!(
                "HTTP/1.1 200 OK\r\nContent-Length: 9000\r\nConnection: close\r\n\r\n{body}"
            )),
            feed(&format!(
                "{}BEGIN:VEVENT\r\nUID:a\r\nSEQUENCE:1\r\nDTSTART:nonsense\r\nEND:VEVENT\r\n",
                single("b", "Beta")
            )),
        ],
        true,
    );
    fixture.sync();
    for reason in [
        "server_error",
        "not_found",
        "invalid_feed",
        "invalid_feed",
        "network_error",
    ] {
        fixture.sync();
        assert_eq!(fixture.titles(), ["Alpha"], "{reason}");
        assert_eq!(
            fixture
                .text("SELECT last_error_code FROM calendar_sync_state")
                .as_deref(),
            Some(reason)
        );
    }

    fixture.sync();
    assert_eq!(fixture.titles(), ["Alpha", "Beta"]);
    assert_eq!(
        fixture
            .text("SELECT last_error_code FROM calendar_sync_state")
            .as_deref(),
        Some("unsupported_resource")
    );
    assert_eq!(fixture.server.finish().len(), 7);
}

#[test]
fn background_passes_wait_for_the_refresh_interval() {
    let fixture = fixture(vec![feed(&single("a", "Alpha"))], false);
    for _ in 0..3 {
        assert_eq!(fixture.sync().outcome, SyncOutcome::Successful);
    }
    assert_eq!(fixture.titles(), ["Alpha"]);
    assert_eq!(fixture.server.finish().len(), 1);
}

#[test]
fn a_subscription_is_renamed_only_in_dayctl() {
    let fixture = fixture(vec![feed(&single("a", "Alpha"))], true);
    fixture
        .database
        .with(|connection| {
            connection.execute(
                "UPDATE calendars SET name = 'Mine', pending_name = 'Mine' WHERE source = 'ics'",
                [],
            )?;
            Ok(())
        })
        .unwrap();
    fixture.sync();
    assert_eq!(
        fixture
            .text("SELECT name || coalesce(pending_name, '') FROM calendars WHERE source = 'ics'"),
        Some("Mine".to_owned())
    );
    let requests = fixture.server.finish();
    assert!(
        requests
            .iter()
            .all(|request| request.line.starts_with("GET "))
    );
}
