mod recorder;
pub(super) use recorder::Recorder;

use super::super::alert::Alert;
use super::super::deliveries::{self, Deliveries};
use super::super::engine::{Context, reconcile};
use super::super::plan::agenda;
use super::super::settings::Settings;
use crate::database::{Database, Error, tests::TempDatabase};
use crate::events::model::Event;
use crate::events::reminder_edits as edits;
use chrono::{DateTime, Utc};
use chrono_tz::Tz;
use serde_json::{Value, json};

pub(super) struct Fixture {
    file: TempDatabase,
    pub(super) database: Database,
    pub(super) notifier: Recorder,
    pub(super) settings: Settings,
    viewer: Tz,
    started_at: DateTime<Utc>,
}

pub(super) fn at(text: &str) -> DateTime<Utc> {
    DateTime::parse_from_rfc3339(text).unwrap().to_utc()
}

impl Fixture {
    pub(super) fn new(viewer: Tz) -> Self {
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

    pub(super) fn restart(&mut self, now: &str) {
        self.started_at = at(now);
        self.database = Database::new(self.file.path());
        self.notifier.presented.lock().unwrap().clear();
    }

    pub(super) fn run(&self, now: &str) -> DateTime<Utc> {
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

    pub(super) fn presented(&self) -> Vec<Alert> {
        std::mem::take(&mut self.notifier.presented.lock().unwrap())
    }

    pub(super) fn withdrawn(&self) -> usize {
        std::mem::take(&mut *self.notifier.withdrawn.lock().unwrap()).len()
    }

    pub(super) fn deliveries(&self, now: &str) -> Deliveries {
        let now = at(now);

        self.database
            .with(|connection| {
                deliveries::list(connection, now, &now.format("%Y-%m-%d").to_string(), 7)
            })
            .unwrap()
    }

    pub(super) fn create(&self, start: &str, end: &str, minutes: &[i32]) -> Event {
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

    pub(super) fn series(
        &self,
        start: &str,
        end: &str,
        frequency: &str,
        minutes: &[i32],
    ) -> String {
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

    pub(super) fn edit_series(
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

    pub(super) fn execute(&self, sql: &str) {
        self.database
            .with(|connection| connection.execute_batch(sql).map_err(Into::into))
            .unwrap();
    }

    pub(super) fn found(&self, now: &str) -> Vec<(String, Vec<i32>, bool)> {
        agenda(&self.database, at(now), self.viewer)
            .unwrap()
            .events
            .into_iter()
            .map(|event| (event.starts_at, event.reminders, event.synced))
            .collect()
    }
}

pub(super) const START: &str = "2026-12-28T09:00:00.000Z";

pub(super) const END: &str = "2026-12-28T10:00:00.000Z";
