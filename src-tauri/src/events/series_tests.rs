use chrono::{DateTime, NaiveDateTime};
use rusqlite::Connection;

use super::model::EventInput;
use super::range;
use super::repository as events;
use super::series::{self, Details, Override, SeriesException, SeriesInput};
use crate::calendars::model::{AccessLevel, ExternalCalendar, NewLocalCalendar};
use crate::calendars::repository as calendars;
use crate::database::{Error, migrations};
use crate::recurrence::{Limits, Recurrence, Schedule, Window, Zone};

const LOCAL: &str = "local-personal";

fn database() -> Connection {
    let mut connection = Connection::open_in_memory().unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    migrations::migrate(&mut connection, migrations::MIGRATIONS).unwrap();
    connection
}

fn local(text: &str) -> NaiveDateTime {
    NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M").unwrap()
}

fn details(title: &str) -> Details {
    Details {
        title: title.to_owned(),
        location: None,
        description: None,
    }
}

fn timed(start: &str, zone: &str) -> Schedule {
    Schedule::Timed {
        start: local(start),
        zone: match zone {
            "UTC" => Zone::Utc,
            name => Zone::named(name).unwrap(),
        },
        seconds: 3_600,
    }
}

fn floating(start: &str) -> Schedule {
    Schedule::Timed {
        start: local(start),
        zone: Zone::Floating,
        seconds: 3_600,
    }
}

fn daily(schedule: Schedule) -> SeriesInput {
    SeriesInput {
        details: details("Standup"),
        schedule,
        recurrence: Recurrence {
            rule: Some("FREQ=DAILY;COUNT=5".to_owned()),
            ..Default::default()
        },
    }
}

fn window(start: &str, end: &str) -> Window {
    let instant = |text: &str| {
        DateTime::parse_from_rfc3339(&format!("{text}T00:00:00Z"))
            .unwrap()
            .to_utc()
    };
    Window {
        start: instant(start),
        end: instant(end),
        viewer: chrono_tz::UTC,
    }
}

fn single(starts_at: &str, ends_at: &str) -> EventInput {
    EventInput {
        title: "Single".to_owned(),
        starts_at: starts_at.to_owned(),
        ends_at: ends_at.to_owned(),
        ..Default::default()
    }
}

fn count(connection: &Connection, table: &str) -> u32 {
    connection
        .query_row(&format!("SELECT count(*) FROM {table}"), [], |row| {
            row.get(0)
        })
        .unwrap()
}

#[test]
fn schedule_changes_cannot_orphan_exceptions() {
    let mut connection = database();
    let schedule = timed("2025-01-01 09:00", "UTC");
    let saved = series::create(&mut connection, LOCAL, daily(schedule)).unwrap();
    let cancelled = |position| SeriesException {
        position,
        replacement: None,
    };
    assert!(
        series::put_exception(
            &mut connection,
            LOCAL,
            &saved.id,
            cancelled(local("2025-01-09 09:00"))
        )
        .is_err()
    );
    series::put_exception(
        &mut connection,
        LOCAL,
        &saved.id,
        cancelled(local("2025-01-02 09:00")),
    )
    .unwrap();
    for changed in [
        timed("2025-01-01 10:00", "UTC"),
        timed("2025-01-01 09:00", "Europe/Prague"),
    ] {
        assert!(series::update(&mut connection, LOCAL, &saved.id, daily(changed)).is_err());
    }
    let mut renamed = daily(schedule);
    renamed.details = details("Renamed");
    let updated = series::update(&mut connection, LOCAL, &saved.id, renamed).unwrap();
    assert_eq!(updated.details.title, "Renamed");
    assert_eq!(updated.exceptions.len(), 1);
}

fn range_of(connection: &Connection, start: &str, end: &str) -> range::RangeResult {
    range::list(connection, &window(start, end), &Limits::default()).unwrap()
}

#[test]
fn series_store_their_time_kind_without_creating_events() {
    let mut connection = database();
    for (schedule, kind, zone, starts) in [
        (
            timed("2025-03-29 09:00", "Europe/Prague"),
            "zoned",
            Some("Europe/Prague"),
            "2025-03-29T09:00:00",
        ),
        (
            timed("2025-03-29 09:00", "UTC"),
            "utc",
            None,
            "2025-03-29T09:00:00Z",
        ),
        (
            floating("2025-03-29 09:00"),
            "floating",
            None,
            "2025-03-29T09:00:00",
        ),
        (
            Schedule::AllDay {
                start: local("2025-03-29 00:00").date(),
                days: 2,
            },
            "date",
            None,
            "2025-03-29",
        ),
    ] {
        let saved = series::create(&mut connection, LOCAL, daily(schedule)).unwrap();
        let stored: (String, Option<String>, String) = connection
            .query_row(
                "SELECT time_kind, time_zone, starts FROM event_series WHERE id = ?1",
                [&saved.id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!(
            stored,
            (kind.to_owned(), zone.map(str::to_owned), starts.to_owned())
        );
        let read = series::read(&connection, LOCAL, &saved.id).unwrap();
        assert_eq!(read.schedule, schedule);
        assert_eq!(read.recurrence, saved.recurrence);
    }
    assert_eq!(count(&connection, "events"), 0);
    assert!(
        connection
            .execute(
                "UPDATE event_series SET time_kind = 'floating' WHERE time_kind = 'utc'",
                []
            )
            .is_err()
    );
    assert!(
        connection
            .execute(
                "UPDATE event_series SET time_zone = NULL WHERE time_kind = 'zoned'",
                []
            )
            .is_err()
    );
}

#[test]
fn floating_series_and_overrides_follow_the_viewer() {
    let mut connection = database();
    let saved =
        series::create(&mut connection, LOCAL, daily(floating("2025-01-01 09:00"))).unwrap();
    series::put_exception(
        &mut connection,
        LOCAL,
        &saved.id,
        SeriesException {
            position: local("2025-01-02 09:00"),
            replacement: Some(Override {
                details: details("Later"),
                schedule: floating("2025-01-02 11:00"),
            }),
        },
    )
    .unwrap();
    for (viewer, expected) in [
        (chrono_tz::UTC, "2025-01-02T11:00:00.000Z"),
        (chrono_tz::Europe::Prague, "2025-01-02T10:00:00.000Z"),
        (chrono_tz::America::Los_Angeles, "2025-01-02T19:00:00.000Z"),
    ] {
        let window = Window {
            viewer,
            ..window("2025-01-01", "2025-01-04")
        };
        let result = range::list(&connection, &window, &Limits::default()).unwrap();
        let moved = &result.items[1];
        assert_eq!(moved.event.content.starts_at, expected);
        assert_eq!(
            moved.occurrence.as_ref().unwrap().id,
            format!("{}/20250102T090000", saved.id)
        );
    }
}

#[test]
fn exceptions_stay_unique_stable_and_leave_with_their_series() {
    let mut connection = database();
    let plain = events::create(
        &mut connection,
        single("2025-01-04T08:00:00Z", "2025-01-04T09:00:00Z"),
    )
    .unwrap();
    let saved = series::create(
        &mut connection,
        LOCAL,
        daily(timed("2025-01-01 09:00", "UTC")),
    )
    .unwrap();
    let position = local("2025-01-02 09:00");
    let moved = SeriesException {
        position,
        replacement: Some(Override {
            details: details("Moved"),
            schedule: timed("2025-02-02 15:00", "America/Los_Angeles"),
        }),
    };
    series::put_exception(&mut connection, LOCAL, &saved.id, moved.clone()).unwrap();
    series::put_exception(&mut connection, LOCAL, &saved.id, moved.clone()).unwrap();
    series::put_exception(
        &mut connection,
        LOCAL,
        &saved.id,
        SeriesException {
            position: local("2025-01-03 09:00"),
            replacement: None,
        },
    )
    .unwrap();
    assert_eq!(count(&connection, "event_exceptions"), 2);
    assert_eq!(
        series::read(&connection, LOCAL, &saved.id)
            .unwrap()
            .exceptions[0],
        moved
    );

    let january = range_of(&connection, "2025-01-01", "2025-01-10");
    let titles: Vec<_> = january
        .items
        .iter()
        .map(|item| item.event.content.starts_at[..10].to_owned())
        .collect();
    assert_eq!(
        titles,
        ["2025-01-01", "2025-01-04", "2025-01-04", "2025-01-05"]
    );
    let overlapping = range_of(&connection, "2025-01-04", "2025-02-01");
    assert_eq!(january.items[1..], overlapping.items[..]);

    let february = range_of(&connection, "2025-02-01", "2025-02-10");
    assert_eq!(february.items.len(), 1);
    assert_eq!(
        february.items[0].occurrence.as_ref().unwrap().id,
        format!("{}/20250102T090000", saved.id)
    );
    assert_eq!(february.items[0].event.content.title, "Moved");
    assert_eq!(
        february.items[0].event.content.starts_at,
        "2025-02-02T23:00:00.000Z"
    );
    assert!(
        range_of(&connection, "2025-02-03", "2025-02-10")
            .items
            .is_empty()
    );

    series::delete_exception(&mut connection, LOCAL, &saved.id, position).unwrap();
    assert!(series::delete_exception(&mut connection, LOCAL, &saved.id, position).is_err());
    series::delete(&mut connection, LOCAL, &saved.id).unwrap();
    assert_eq!(count(&connection, "event_series"), 0);
    assert_eq!(count(&connection, "event_exceptions"), 0);
    assert_eq!(events::list(&mut connection).unwrap()[0].id, plain.id);
}

#[test]
fn invalid_input_is_rejected_without_writes() {
    let mut connection = database();
    let utc = timed("2025-01-01 09:00", "UTC");
    let mut empty = daily(utc);
    empty.recurrence.rule = None;
    let mut untitled = daily(utc);
    untitled.details.title = " ".to_owned();
    let mut unsynchronized = daily(utc);
    unsynchronized.recurrence.rule = Some("FREQ=MONTHLY;BYDAY=2MO".to_owned());
    let zero = daily(Schedule::Timed {
        start: local("2025-01-01 09:00"),
        zone: Zone::Utc,
        seconds: 0,
    });
    for input in [empty, untitled, unsynchronized, zero] {
        assert!(series::create(&mut connection, LOCAL, input).is_err());
    }
    assert_eq!(count(&connection, "event_series"), 0);

    let saved = series::create(&mut connection, LOCAL, daily(utc)).unwrap();
    let change = |schedule, title: &str| SeriesException {
        position: local("2025-01-02 09:00"),
        replacement: Some(Override {
            details: details(title),
            schedule,
        }),
    };
    let nothing = Schedule::AllDay {
        start: local("2025-01-02 00:00").date(),
        days: 0,
    };
    for exception in [change(nothing, "Title"), change(utc, "")] {
        assert!(series::put_exception(&mut connection, LOCAL, &saved.id, exception).is_err());
    }
    assert!(series::read(&connection, LOCAL, "not-an-id").is_err());
    assert_eq!(count(&connection, "event_exceptions"), 0);
}

#[test]
fn writes_stay_inside_their_local_calendar() {
    let mut connection = database();
    let new_calendar = |connection: &mut Connection| {
        calendars::create_local(
            connection,
            NewLocalCalendar {
                name: "Other".to_owned(),
                color: "#112233".to_owned(),
            },
        )
        .unwrap()
    };
    let other = new_calendar(&mut connection);
    let account = "12345678-1234-1234-1234-123456789012";
    connection
        .execute(
            "INSERT INTO accounts (id, provider, provider_subject, email, status, created_at, updated_at)
             VALUES (?1, 'google', 'subject', 'a@example.test', 'connected', 'c', 'u')",
            [account],
        )
        .unwrap();
    calendars::sync_external(
        &mut connection,
        account,
        vec![ExternalCalendar {
            rename_scope: None,
            provider_calendar_id: "remote".to_owned(),
            name: "Remote".to_owned(),
            access_level: AccessLevel::Owner,
            color: None,
        }],
    )
    .unwrap();
    let remote: String = connection
        .query_row(
            "SELECT id FROM calendars WHERE source = 'google'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    let input = daily(timed("2025-01-01 09:00", "UTC"));
    assert!(series::create(&mut connection, &remote, input.clone()).is_err());
    let saved = series::create(&mut connection, LOCAL, input.clone()).unwrap();

    assert!(matches!(
        series::read(&connection, &other.id, &saved.id),
        Err(Error::NotFound)
    ));
    assert!(series::update(&mut connection, &other.id, &saved.id, input).is_err());
    assert!(series::delete(&mut connection, &other.id, &saved.id).is_err());
    assert!(matches!(
        events::delete(&mut connection, &saved.id),
        Err(Error::NotFound)
    ));
    assert_eq!(count(&connection, "sync_outbox"), 0);

    series::put_exception(
        &mut connection,
        LOCAL,
        &saved.id,
        SeriesException {
            position: local("2025-01-02 09:00"),
            replacement: None,
        },
    )
    .unwrap();
    calendars::delete_local(&mut connection, LOCAL).unwrap();
    assert_eq!(count(&connection, "event_series"), 0);
    assert_eq!(count(&connection, "event_exceptions"), 0);
}

#[test]
fn range_reports_failed_series_apart_from_empty_ones() {
    let mut connection = database();
    let legacy = events::create(
        &mut connection,
        single("2025-01-02T08:00:00Z", "2025-01-02T09:00:00Z"),
    )
    .unwrap();
    connection
        .execute(
            r#"UPDATE events SET recurrence = '["RRULE:FREQ=DAILY"]' WHERE id = ?1"#,
            [&legacy.id],
        )
        .unwrap();
    let utc = timed("2025-01-01 09:00", "UTC");
    series::create(&mut connection, LOCAL, daily(utc)).unwrap();
    series::create(
        &mut connection,
        LOCAL,
        daily(timed("2030-01-01 09:00", "UTC")),
    )
    .unwrap();
    let mut hourly = daily(utc);
    hourly.recurrence.rule = Some("FREQ=HOURLY".to_owned());
    let unsupported = series::create(&mut connection, LOCAL, hourly).unwrap();
    let corrupt = series::create(&mut connection, LOCAL, daily(utc)).unwrap();
    connection
        .execute(
            "UPDATE event_series SET time_kind = 'zoned', time_zone = 'Mars/Olympus',
             starts = '2025-01-01T09:00:00' WHERE id = ?1",
            [&corrupt.id],
        )
        .unwrap();

    let result = range_of(&connection, "2025-01-02", "2025-01-03");
    let starts: Vec<_> = result
        .items
        .iter()
        .map(|item| item.event.content.starts_at.as_str())
        .collect();
    assert_eq!(
        starts,
        ["2025-01-02T08:00:00.000Z", "2025-01-02T09:00:00.000Z"]
    );
    let mut failed: Vec<_> = result.failed.iter().map(|item| &item.series_id).collect();
    failed.sort();
    let mut expected = vec![&unsupported.id, &corrupt.id];
    expected.sort();
    assert_eq!(failed, expected);
    assert!(result.failed.iter().all(|item| item.calendar_id == LOCAL));
}

#[test]
#[ignore = "measurement: cargo test --release range_benchmark -- --ignored --nocapture"]
fn range_benchmark() {
    let mut connection = database();
    for index in 0..10_000 {
        let day = 1 + index % 28;
        events::create(
            &mut connection,
            single(
                &format!("2026-{:02}-{day:02}T10:00:00Z", 1 + index % 12),
                &format!("2026-{:02}-{day:02}T11:00:00Z", 1 + index % 12),
            ),
        )
        .unwrap();
    }
    let rules = [
        ("2015-01-05 09:00", "FREQ=DAILY"),
        ("2015-01-05 09:00", "FREQ=WEEKLY;BYDAY=MO,WE,FR"),
        ("2015-01-30 09:00", "FREQ=MONTHLY;BYDAY=-1FR"),
        ("2015-01-05 09:00", "FREQ=YEARLY"),
    ];
    for index in 0..200 {
        let (start, rule) = rules[index % rules.len()];
        let mut input = daily(timed(start, "Europe/Prague"));
        input.recurrence.rule = Some(rule.to_owned());
        series::create(&mut connection, LOCAL, input).unwrap();
    }
    let measure = |connection: &Connection, label: &str, start: &str, end: &str| {
        let started = std::time::Instant::now();
        let result = range_of(connection, start, end);
        println!(
            "{label}: {} items, {} failed, {:?}",
            result.items.len(),
            result.failed.len(),
            started.elapsed()
        );
    };
    measure(
        &connection,
        "10000 events + 200 series, 42 days",
        "2026-06-01",
        "2026-07-13",
    );
    connection.execute("DELETE FROM events", []).unwrap();
    measure(
        &connection,
        "200 series, 42 days in 2180",
        "2180-06-01",
        "2180-07-13",
    );
    connection.execute("DELETE FROM event_series", []).unwrap();
    for _ in 0..200 {
        let mut input = daily(timed("1904-02-29 09:00", "Europe/Prague"));
        input.recurrence.rule = Some("FREQ=DAILY;BYMONTH=2;BYMONTHDAY=29;BYDAY=MO".to_owned());
        series::create(&mut connection, LOCAL, input).unwrap();
    }
    measure(
        &connection,
        "200 sparse series from 1904, 42 days in 2026",
        "2026-06-01",
        "2026-07-13",
    );
}
