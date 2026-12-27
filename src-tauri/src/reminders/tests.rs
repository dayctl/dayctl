use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};

use chrono::{DateTime, TimeDelta, Utc};
use chrono_tz::{Europe::Prague, Tz, UTC};
use serde_json::{Value, json};

use super::alert::Alert;
use super::deliveries::{self, Deliveries, Target};
use super::engine::{Context, Notifier, reconcile};
use super::plan::agenda;
use super::settings::Settings;
use super::store;
use crate::database::{Database, Error, tests::TempDatabase};
use crate::events::model::Event;
use crate::events::reminder_edits as edits;

#[derive(Default)]
struct Recorder {
    denied: AtomicBool,
    in_front: AtomicBool,
    rejecting: AtomicBool,
    presented: Mutex<Vec<Alert>>,
    withdrawn: Mutex<Vec<String>>,
}

impl Notifier for Recorder {
    fn authorized(&self) -> bool {
        !self.denied.load(Relaxed)
    }
    fn shows_in_app(&self, _: &str) -> bool {
        self.in_front.load(Relaxed)
    }
    fn present(&self, alerts: &[Alert]) -> Vec<String> {
        self.presented.lock().unwrap().extend_from_slice(alerts);
        if !self.rejecting.load(Relaxed) {
            return Vec::new();
        }
        alerts.iter().map(|alert| alert.id.clone()).collect()
    }
    fn withdraw(&self, ids: &[String]) {
        self.withdrawn.lock().unwrap().extend_from_slice(ids);
    }
}

struct Fixture {
    file: TempDatabase,
    database: Database,
    notifier: Recorder,
    settings: Settings,
    viewer: Tz,
    started_at: DateTime<Utc>,
}

fn at(text: &str) -> DateTime<Utc> {
    DateTime::parse_from_rfc3339(text).unwrap().to_utc()
}

impl Fixture {
    fn new(viewer: Tz) -> Self {
        let file = TempDatabase::new();

        Self {
            database: Database::new(file.path()),
            file,
            notifier: Recorder::default(),
            settings: Settings::read(None),
            viewer,
            started_at: at("2026-12-01T00:00:00Z"),
        }
    }

    fn restart(&mut self, now: &str) {
        self.started_at = at(now);
        self.database = Database::new(self.file.path());
        self.notifier.presented.lock().unwrap().clear();
    }

    fn run(&self, now: &str) -> DateTime<Utc> {
        let now = at(now);
        let found = agenda(&self.database, now, self.viewer).unwrap();

        reconcile(
            &self.database,
            &self.notifier,
            &self.settings,
            &found,
            &Context {
                now,
                viewer: self.viewer,
                started_at: self.started_at,
                register_again: false,
            },
        )
        .unwrap()
        .wake_at
    }

    fn presented(&self) -> Vec<Alert> {
        std::mem::take(&mut self.notifier.presented.lock().unwrap())
    }

    fn withdrawn(&self) -> usize {
        std::mem::take(&mut *self.notifier.withdrawn.lock().unwrap()).len()
    }

    fn deliveries(&self, now: &str) -> Deliveries {
        let now = at(now);

        self.database
            .with(|connection| {
                deliveries::list(connection, now, &now.format("%Y-%m-%d").to_string(), 7)
            })
            .unwrap()
    }

    fn create(&self, start: &str, end: &str, minutes: &[i32]) -> Event {
        let input = json!({
            "title": "Review", "location": "Room 2", "allDay": start.len() == 10,
            "startsAt": start, "endsAt": end,
        });

        self.database
            .with(|connection| {
                edits::create(
                    connection,
                    serde_json::from_value(input).unwrap(),
                    Some(minutes.to_vec()),
                )
            })
            .unwrap()
    }

    fn series(&self, start: &str, end: &str, frequency: &str, minutes: &[i32]) -> String {
        let request = json!({
            "calendarId": "local-personal", "title": "Standup", "allDay": start.len() == 10,
            "startsAt": start, "endsAt": end, "timeZone": self.viewer.name(),
            "recurrence": { "frequency": frequency, "interval": 1, "end": { "kind": "never" } },
        });

        self.database
            .with(|connection| {
                edits::create_series(
                    connection,
                    &serde_json::from_value(request).unwrap(),
                    Some(minutes.to_vec()),
                )
            })
            .unwrap()
            .series_id
    }

    fn edit_series(
        &self,
        (series, position): (&str, &str),
        scope: &str,
        (start, end): (&str, &str),
        reminders: Option<Vec<i32>>,
        reminders_only: bool,
    ) -> Result<Value, Error> {
        self.database.with(|connection| {
            let revision: i64 = connection.query_row(
                "SELECT revision FROM event_series WHERE id = ?1",
                [series],
                |row| row.get(0),
            )?;
            let request = json!({
                "seriesId": series, "originalStart": position,
                "expectedRevision": revision.to_string(), "scope": scope,
                "timeZone": self.viewer.name(),
                "event": { "title": "Standup", "allDay": false, "startsAt": start, "endsAt": end },
            });
            let outcome = edits::update_series(
                connection,
                &serde_json::from_value(request).unwrap(),
                reminders,
                reminders_only,
            )?;
            Ok(serde_json::to_value(outcome).unwrap())
        })
    }

    fn execute(&self, sql: &str) {
        self.database
            .with(|connection| connection.execute_batch(sql).map_err(Into::into))
            .unwrap();
    }

    fn found(&self, now: &str) -> Vec<(String, Vec<i32>, bool)> {
        agenda(&self.database, at(now), self.viewer)
            .unwrap()
            .events
            .into_iter()
            .map(|event| (event.starts_at, event.reminders, event.synced))
            .collect()
    }
}

const START: &str = "2026-12-28T09:00:00.000Z";
const END: &str = "2026-12-28T10:00:00.000Z";

#[test]
fn registers_an_alert_ahead_and_records_it_once() {
    let mut fixture = Fixture::new(Prague);
    fixture.create(START, END, &[10, 10, 60]);

    assert_eq!(
        fixture.run("2026-12-28T07:30:00Z"),
        at("2026-12-28T08:00:00Z")
    );
    let registered = fixture.presented();
    assert_eq!(registered.len(), 2);
    let first = registered.iter().min_by_key(|alert| alert.at).unwrap();
    assert_eq!(first.at, Some(at("2026-12-28T08:00:00Z")));
    assert_eq!(first.title, "Review");
    assert_eq!(first.body, "Today at 10:00\nRoom 2");

    fixture.run("2026-12-28T08:00:00Z");
    fixture.run("2026-12-28T08:00:01Z");
    fixture.restart("2026-12-28T08:01:00Z");
    fixture.run("2026-12-28T08:01:00Z");

    assert_eq!(fixture.presented(), []);
    assert_eq!(fixture.withdrawn(), 0);
    let listed = fixture.deliveries("2026-12-28T08:01:00Z");
    assert_eq!((listed.active.len(), listed.history.len()), (0, 1));
}

#[test]
fn an_alert_shown_while_the_app_was_closed_is_not_repeated() {
    let mut fixture = Fixture::new(UTC);
    fixture.create(START, END, &[10]);
    fixture.run("2026-12-28T07:30:00Z");
    fixture.restart("2026-12-28T09:30:00Z");
    fixture.notifier.in_front.store(true, Relaxed);

    fixture.run("2026-12-28T09:30:00Z");

    assert_eq!(fixture.presented(), []);
    assert_eq!(fixture.deliveries("2026-12-28T09:30:00Z").active, []);
    assert_eq!(fixture.deliveries("2026-12-28T09:30:00Z").history.len(), 1);
}

#[test]
fn does_not_look_at_reminders_from_before_the_first_run() {
    let fixture = Fixture::new(UTC);
    fixture.create(START, END, &[10]);

    fixture.run("2026-12-28T08:55:00Z");

    assert_eq!(fixture.presented(), []);
    assert_eq!(
        fixture.deliveries("2026-12-28T08:55:00Z"),
        Deliveries::default()
    );
}

#[test]
fn overdue_alerts_follow_the_missed_setting() {
    for (notify, now, presented, missed) in [
        (true, "2026-12-28T09:20:00Z", 1, false),
        (true, "2026-12-28T10:20:00Z", 0, true),
        (false, "2026-12-28T09:20:00Z", 0, true),
    ] {
        let mut fixture = Fixture::new(UTC);
        fixture.settings.notify_missed = notify;
        fixture.run("2026-12-28T07:30:00Z");
        fixture.create(START, END, &[10]);

        fixture.run(now);

        assert_eq!(fixture.presented().len(), presented, "{now}");
        assert_eq!(fixture.deliveries(now).history[0].missed, missed, "{now}");
    }
}

#[test]
fn moving_or_deleting_an_event_replaces_its_alerts() {
    let fixture = Fixture::new(UTC);
    let event = fixture.create(START, END, &[10]);
    fixture.run("2026-12-28T07:30:00Z");
    fixture.presented();
    let moved = json!({
        "title": "Review", "startsAt": "2026-12-28T12:00:00.000Z",
        "endsAt": "2026-12-28T13:00:00.000Z",
    });
    fixture
        .database
        .with(|connection| {
            edits::update(
                connection,
                &event.id,
                serde_json::from_value(moved).unwrap(),
                None,
                false,
            )
        })
        .unwrap();

    fixture.run("2026-12-28T07:31:00Z");

    assert_eq!(fixture.withdrawn(), 1);
    assert_eq!(fixture.presented()[0].at, Some(at("2026-12-28T11:50:00Z")));

    fixture.execute(&format!("DELETE FROM events WHERE id = '{}'", event.id));
    fixture.run("2026-12-28T11:50:00Z");
    assert_eq!(fixture.withdrawn(), 1);
    assert_eq!(fixture.presented(), []);
    fixture
        .database
        .with(|connection| {
            let left: i64 =
                connection
                    .query_row("SELECT COUNT(*) FROM event_reminders", [], |row| row.get(0))?;
            assert_eq!(left, 0);
            Ok(())
        })
        .unwrap();
}

#[test]
fn a_snoozed_alert_returns_until_the_event_moves() {
    let fixture = Fixture::new(UTC);
    let event = fixture.create(START, END, &[10]);
    fixture.run("2026-12-28T08:49:00Z");
    fixture.run("2026-12-28T08:50:00Z");
    let id = format!("{}@{START}#10", event.id);
    let snooze = |until: &str| {
        fixture
            .database
            .with(|connection| deliveries::snooze(connection, &id, at(until)))
            .unwrap();
    };
    fixture.presented();

    snooze("2026-12-28T09:00:00Z");
    assert_eq!(
        fixture.run("2026-12-28T08:51:00Z"),
        at("2026-12-28T09:00:00Z")
    );
    assert_eq!(fixture.presented()[0].at, Some(at("2026-12-28T09:00:00Z")));
    fixture.run("2026-12-28T09:00:00Z");
    fixture.run("2026-12-28T09:00:30Z");
    assert_eq!(fixture.presented(), []);
    assert!(fixture.deliveries("2026-12-28T09:00:30Z").history[0].unread);

    snooze("2026-12-28T09:10:00Z");
    fixture.execute("UPDATE events SET starts_at = '2026-12-28T09:30:00.000Z'");
    fixture.run("2026-12-28T09:10:00Z");
    assert_eq!(fixture.presented()[0].at, Some(at("2026-12-28T09:20:00Z")));
    assert!(matches!(
        fixture.database.with(|connection| deliveries::snooze(
            connection,
            "gone",
            at("2026-12-28T09:10:00Z")
        )),
        Err(Error::NotFound)
    ));
}

#[test]
fn an_alert_opens_its_event_without_a_stored_delivery() {
    let target = Target::of("series/20261229T090000@2026-12-29T09:00:00.000Z#10").unwrap();

    assert_eq!(target.event_id, "series/20261229T090000");
    assert_eq!(target.starts_at, "2026-12-29T09:00:00.000Z");
    assert!(!target.all_day);
    assert!(Target::of("event@2026-12-29#-540").unwrap().all_day);
    assert_eq!(Target::of("test"), None);
}

#[test]
fn an_alert_due_within_seconds_is_shown_instead_of_registered() {
    let fixture = Fixture::new(UTC);
    fixture.run("2026-12-28T08:49:00Z");
    fixture.create(START, END, &[10]);

    fixture.run("2026-12-28T08:49:59Z");
    assert_eq!(fixture.presented(), []);
    fixture.run("2026-12-28T08:50:00Z");

    assert_eq!(fixture.presented()[0].at, None);
}

#[test]
fn turning_the_clock_back_does_not_repeat_alerts() {
    let fixture = Fixture::new(UTC);
    fixture.create(START, END, &[10]);
    fixture.run("2026-12-28T08:49:00Z");
    fixture.run("2026-12-28T08:50:00Z");
    fixture.presented();

    fixture.run("2026-12-28T08:00:00Z");
    fixture.run("2026-12-28T08:50:00Z");

    assert_eq!(fixture.presented(), []);
}

#[test]
fn alerts_go_to_the_window_in_front_or_when_the_system_refuses() {
    for (denied, in_front) in [(false, true), (true, false)] {
        let fixture = Fixture::new(UTC);
        fixture.run("2026-12-28T08:49:00Z");
        fixture.create(START, END, &[10]);
        fixture.notifier.denied.store(denied, Relaxed);
        fixture.notifier.in_front.store(in_front, Relaxed);

        fixture.run("2026-12-28T08:50:00Z");

        assert_eq!(fixture.presented(), []);
        assert_eq!(fixture.deliveries("2026-12-28T08:50:00Z").active.len(), 1);
        assert_eq!(fixture.deliveries("2026-12-28T10:50:00Z").active.len(), 0);
    }
}

#[test]
fn privacy_hides_the_title_and_location() {
    let mut fixture = Fixture::new(UTC);
    fixture.create(START, END, &[10]);
    fixture.run("2026-12-28T08:00:00Z");
    fixture.presented();
    fixture.settings.details = false;

    fixture.run("2026-12-28T08:01:00Z");

    let replaced = fixture.presented();
    assert_eq!(replaced[0].title, "Upcoming event");
    assert_eq!(replaced[0].body, "Today at 09:00");
}

#[test]
fn turning_native_alerts_off_withdraws_what_was_registered() {
    let mut fixture = Fixture::new(UTC);
    fixture.create(START, END, &[10]);
    fixture.run("2026-12-28T08:00:00Z");
    fixture.settings.native = false;

    fixture.run("2026-12-28T08:01:00Z");

    assert_eq!(fixture.withdrawn(), 1);
}

#[test]
fn keeps_wall_clock_time_across_a_time_change() {
    let fixture = Fixture::new(Prague);
    fixture.series(
        "2027-03-27T08:00:00.000Z",
        "2027-03-27T09:00:00.000Z",
        "daily",
        &[30],
    );
    fixture.create("2027-03-28", "2027-03-29", &[-540, 900]);

    fixture.run("2027-03-27T00:00:00Z");

    let mut times: Vec<_> = fixture
        .presented()
        .into_iter()
        .filter_map(|alert| alert.at)
        .filter(|time| *time < at("2027-03-29T00:00:00Z"))
        .collect();
    times.sort();
    assert_eq!(
        times,
        [
            at("2027-03-27T07:30:00Z"),
            at("2027-03-27T08:00:00Z"),
            at("2027-03-28T06:30:00Z"),
            at("2027-03-28T07:00:00Z"),
        ]
    );
}

#[test]
fn occurrences_keep_their_own_reminders_through_series_edits() {
    let fixture = Fixture::new(UTC);
    let series = fixture.series(START, END, "daily", &[10]);
    let second = ("2026-12-29T09:00:00.000Z", "2026-12-29T10:00:00.000Z");
    fixture
        .edit_series(
            (&series, "20261229T090000"),
            "occurrence",
            second,
            Some(vec![45]),
            true,
        )
        .unwrap();
    let reminders = || -> Vec<_> {
        fixture
            .found("2026-12-28T00:00:00Z")
            .into_iter()
            .take(3)
            .map(|(start, minutes, _)| (start[8..16].to_owned(), minutes))
            .collect()
    };
    let expected = |time: &str, minutes: [i32; 3]| -> Vec<_> {
        (28..)
            .zip(minutes)
            .map(|(day, minutes)| (format!("{day}T{time}"), vec![minutes]))
            .collect()
    };
    assert_eq!(reminders(), expected("09:00", [10, 45, 10]));

    fixture
        .edit_series(
            (&series, "20261228T090000"),
            "series",
            ("2026-12-28T11:00:00.000Z", "2026-12-28T12:00:00.000Z"),
            None,
            false,
        )
        .unwrap();
    assert_eq!(reminders(), expected("11:00", [10, 45, 10]));

    let split = fixture
        .edit_series(
            (&series, "20261229T110000"),
            "following",
            ("2026-12-29T12:00:00.000Z", "2026-12-29T13:00:00.000Z"),
            None,
            false,
        )
        .unwrap();
    let created = split["createdSeriesId"].as_str().unwrap();
    let mut moved = expected("12:00", [10, 45, 10]);
    moved[0].0 = "28T11:00".to_owned();
    assert_eq!(reminders(), moved);

    fixture
        .edit_series(
            (created, "20261229T120000"),
            "series",
            ("2026-12-29T12:00:00.000Z", "2026-12-29T13:00:00.000Z"),
            Some(vec![5]),
            true,
        )
        .unwrap();
    moved[1].1 = vec![5];
    moved[2].1 = vec![5];
    assert_eq!(reminders(), moved);
}

#[test]
fn cancelled_occurrences_do_not_alert() {
    let fixture = Fixture::new(UTC);
    let series = fixture.series(START, END, "daily", &[10]);
    fixture.run("2026-12-28T00:00:00Z");
    fixture.presented();
    let request = json!({
        "seriesId": series, "originalStart": "20261229T090000",
        "expectedRevision": "1", "scope": "occurrence",
    });
    fixture
        .database
        .with(|connection| {
            let revision: i64 =
                connection.query_row("SELECT revision FROM event_series", [], |row| row.get(0))?;
            let mut request = request.clone();
            request["expectedRevision"] = json!(revision.to_string());
            crate::events::series_edit_request::delete(
                connection,
                &serde_json::from_value(request).unwrap(),
            )
        })
        .unwrap();

    fixture.run("2026-12-28T00:01:00Z");

    assert_eq!(fixture.withdrawn(), 1);
    assert_eq!(fixture.presented(), []);
}

const GOOGLE: &str = "
    INSERT INTO accounts (id, provider, provider_subject, email, status, created_at, updated_at)
    VALUES ('22222222-2222-4222-8222-222222222222', 'google', 'subject', 'a@example.com', 'connected', 'now', 'now');
    INSERT INTO calendars (id, account_id, provider_calendar_id, source, name, color,
        access_level, created_at, updated_at)
    VALUES ('remote', '22222222-2222-4222-8222-222222222222', 'remote', 'google', 'Remote',
        '#446688', 'owner', 'now', 'now');
    INSERT INTO calendar_default_reminders
    VALUES ('remote', '[{\"method\":\"popup\",\"minutes\":15}]');
    INSERT INTO events (id, calendar_id, title, all_day, starts_at, ends_at, created_at, updated_at)
    VALUES ('11111111-1111-4111-8111-111111111111', 'remote', 'Remote', 0,
        '2026-12-28T09:00:00.000Z', '2026-12-28T10:00:00.000Z', 'now', 'now');
    INSERT INTO external_event_links
        (id, event_id, account_id, calendar_id, provider_event_id, etag, provider_payload)
    VALUES ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', 'remote', 'master_1', 'etag',
        '{\"recurringEventId\":\"master\",\"originalStartTime\":{\"dateTime\":\"2026-12-28T09:00:00Z\"},\"reminders\":{\"useDefault\":true}}');
";

#[test]
fn reads_provider_reminders_and_overrides_them_only_locally() {
    let mut fixture = Fixture::new(UTC);
    fixture.execute(GOOGLE);
    let id = "11111111-1111-4111-8111-111111111111";
    let now = "2026-12-28T00:00:00Z";
    let start = START.to_owned();
    assert_eq!(fixture.found(now), [(start.clone(), vec![15], true)]);

    fixture.settings.synced = false;
    fixture.run(now);
    assert_eq!(fixture.presented(), []);

    let set = |scope: &str, minutes: i32| {
        let request = json!({
            "seriesId": id, "originalStart": "20261228T090000", "expectedRevision": "etag",
            "scope": scope, "timeZone": "UTC",
            "event": { "title": "Remote", "allDay": false, "startsAt": START, "endsAt": END },
        });
        fixture.database.with(|connection| {
            edits::update_series(
                connection,
                &serde_json::from_value(request).unwrap(),
                Some(vec![minutes]),
                true,
            )
        })
    };
    set("occurrence", 5).unwrap();
    assert_eq!(fixture.found(now), [(start.clone(), vec![5], false)]);
    set("series", 20).unwrap();
    assert_eq!(fixture.found(now), [(start, vec![20], false)]);
    assert!(set("following", 1).is_err());

    fixture
        .database
        .with(|connection| {
            let queued: i64 =
                connection.query_row("SELECT COUNT(*) FROM sync_outbox", [], |row| row.get(0))?;
            assert_eq!(queued, 0);
            Ok(())
        })
        .unwrap();
}

#[test]
fn removing_a_calendar_removes_its_reminders_and_history() {
    let fixture = Fixture::new(UTC);
    fixture.execute(GOOGLE);
    fixture.run("2026-12-28T08:40:00Z");
    fixture.run("2026-12-28T08:45:00Z");
    assert_eq!(fixture.deliveries("2026-12-28T08:45:00Z").history.len(), 1);
    fixture.execute("INSERT INTO event_reminders VALUES ('remote/master', '[5]')");

    fixture.execute(
        "DELETE FROM events WHERE calendar_id = 'remote'; DELETE FROM calendars WHERE id = 'remote'",
    );

    assert_eq!(
        fixture.deliveries("2026-12-28T08:45:00Z"),
        Deliveries::default()
    );
    fixture.execute(
        "CREATE TABLE empty_check (n INTEGER CHECK (n = 0)) STRICT;
        INSERT INTO empty_check SELECT COUNT(*) FROM event_reminders;
        DROP TABLE empty_check;",
    );
    fixture.run("2026-12-28T08:46:00Z");
}

#[test]
fn an_unreadable_database_is_reported_instead_of_crashing() {
    let fixture = Fixture::new(UTC);
    fixture.execute("DROP TABLE reminder_state");
    let now = at("2026-12-28T00:00:00Z");
    let found = agenda(&fixture.database, now, UTC).unwrap();

    assert!(
        reconcile(
            &fixture.database,
            &fixture.notifier,
            &fixture.settings,
            &found,
            &Context {
                now,
                viewer: UTC,
                started_at: now,
                register_again: false,
            }
        )
        .is_err()
    );
}

#[test]
fn rejects_reminders_outside_the_supported_range() {
    assert_eq!(store::checked(vec![30, 5, 30]).unwrap(), [5, 30]);
    assert!(store::checked(vec![28 * 24 * 60 + 1]).is_err());
    assert!(store::checked((0..9).collect()).is_err());
    assert_eq!(TimeDelta::minutes(28 * 24 * 60), store::LONGEST_LEAD);
}

#[test]
fn a_rejected_registration_is_tried_again_and_shown_in_the_app_when_due() {
    let fixture = Fixture::new(UTC);
    fixture.run("2026-12-07T08:00:00Z");
    fixture.create("2026-12-07T10:00:00Z", "2026-12-07T11:00:00Z", &[10]);
    fixture.notifier.rejecting.store(true, Relaxed);

    for now in ["2026-12-07T08:00:01Z", "2026-12-07T08:30:00Z"] {
        fixture.run(now);
        assert_eq!(fixture.presented().len(), 1, "{now}");
    }

    fixture.run("2026-12-07T09:50:00Z");
    assert_eq!(fixture.presented().len(), 1);
    assert_eq!(fixture.deliveries("2026-12-07T09:50:01Z").active.len(), 1);

    fixture.run("2026-12-07T09:51:00Z");
    assert!(fixture.presented().is_empty());
}

#[test]
fn a_rejected_alert_is_missed_when_nothing_else_may_show_it() {
    let mut fixture = Fixture::new(UTC);
    fixture.settings.in_app = false;
    fixture.run("2026-12-07T08:00:00Z");
    fixture.create("2026-12-07T10:00:00Z", "2026-12-07T11:00:00Z", &[10]);
    fixture.notifier.rejecting.store(true, Relaxed);
    fixture.run("2026-12-07T09:50:00Z");

    let found = fixture.deliveries("2026-12-07T09:50:01Z");
    assert!(found.active.is_empty());
    assert!(found.history[0].missed);
}

#[test]
fn an_alert_registered_before_permission_was_withdrawn_is_shown_in_the_app() {
    let fixture = Fixture::new(UTC);
    fixture.run("2026-12-07T08:00:00Z");
    fixture.create("2026-12-07T10:00:00Z", "2026-12-07T11:00:00Z", &[10]);
    fixture.run("2026-12-07T08:00:01Z");
    fixture.notifier.denied.store(true, Relaxed);
    fixture.run("2026-12-07T09:50:00Z");

    assert_eq!(fixture.deliveries("2026-12-07T09:50:01Z").active.len(), 1);
}
