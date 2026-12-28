use super::super::engine::{self, Context};
use super::super::plan::{self, Agenda};
use super::super::settings::Settings;
use super::super::{countdown, native};
use super::{AGENDA_AGE, RETRY, ReminderService, Response, SHORTEST_WAIT, locked, viewer};
use crate::database::Result;
#[cfg(target_os = "macos")]
use crate::menu_bar;
use chrono::{DateTime, Utc};

impl ReminderService {
    pub(super) fn run(&self) {
        let started_at = Utc::now();
        let mut agenda: Option<(DateTime<Utc>, Agenda)> = None;
        let mut first = true;

        loop {
            let now = Utc::now();
            let context = Context {
                now,
                viewer: viewer(),
                started_at,
                register_again: first,
            };
            let wake_at = self.evaluate(&mut agenda, &context).unwrap_or_else(|_| {
                eprintln!("[dayctl] reminders could not be evaluated");
                agenda = None;
                now + RETRY
            });
            first = false;

            let wait = (wake_at - Utc::now())
                .to_std()
                .unwrap_or_default()
                .max(SHORTEST_WAIT);
            let (mut queue, _) = self
                .changed
                .wait_timeout_while(locked(&self.queue), wait, |queue| {
                    !queue.dirty && !queue.stopped
                })
                .unwrap_or_else(|error| error.into_inner());
            if queue.stopped {
                return;
            }
            if std::mem::take(&mut queue.dirty) {
                agenda = None;
            }
        }
    }

    pub(super) fn evaluate(
        &self,
        agenda: &mut Option<(DateTime<Utc>, Agenda)>,
        context: &Context,
    ) -> Result<DateTime<Utc>> {
        if let Some(permission) = native::read_permission() {
            self.set_permission(permission);
        }
        let settings = self.settings();
        let current = match agenda.take() {
            Some(current) if (current.0..current.0 + AGENDA_AGE).contains(&context.now) => current,
            _ => (
                context.now,
                plan::agenda(&self.database, context.now, context.viewer)?,
            ),
        };
        let current = agenda.insert(current);
        let outcome = engine::reconcile(&self.database, self, &settings, &current.1, context)?;
        let responses = std::mem::take(&mut locked(&self.queue).responses);

        for (id, response) in &responses {
            let _ = match response {
                Response::Snooze => self.snooze(id, None),
                Response::Open | Response::Dismiss => self.dismiss(id),
            };
        }
        if outcome.changed {
            self.announce();
        }
        Ok(outcome
            .wake_at
            .min(self.show_countdown(&settings, &current.1, context.now)))
    }

    pub(super) fn show_countdown(
        &self,
        settings: &Settings,
        agenda: &Agenda,
        now: DateTime<Utc>,
    ) -> DateTime<Utc> {
        let countdown = (settings.menu_bar && settings.countdown)
            .then(|| countdown::next(&agenda.events, now))
            .flatten();
        let next = countdown
            .as_ref()
            .map_or(now + AGENDA_AGE, |countdown| countdown.changes_at);

        #[cfg(target_os = "macos")]
        menu_bar::set_countdown(&self.app, countdown.map(|countdown| countdown.text));
        next
    }
}
