# Reminders

`src-tauri/src/reminders` decides when a reminder is due and who shows it. The frontend edits reminders, shows alerts and never schedules one.

## Reminder data

A reminder is a number of minutes before the start, from 24 hours after it to 4 weeks before it, and an event has up to eight. For an all-day event the minutes count from midnight in the current time zone, so `-540` is 09:00 on the day and `900` is 09:00 the day before.

Reminders come from the first of these that exists:

1. A choice made in dayctl, stored in `event_reminders`. An empty list is a choice too and silences the event.
2. For one occurrence of a series, the choice made for the whole series.
3. Google pop-up reminders, including the defaults of the calendar, or relative `DISPLAY` and `AUDIO` alarms in the CalDAV resource. `notifications.synced_reminders` turns these off.

New events get the default for timed or all-day events, chosen in Settings. Existing events are never given a default.

Reminders set in dayctl stay in the local database. They are not sent to Google or a CalDAV server, and saving them alone does not queue a synchronization. The editor and the details say where a reminder comes from. Provider reminders of other kinds, such as email or an alarm at a fixed date, are not shown and stay as they are on the server. Once a provider reminder has been changed in dayctl, the local choice keeps winning; there is no control to return to the provider's.

A change to a repeating event applies to one occurrence or to all, as chosen in the scope question. Changing only the reminders of this and following events is refused for synchronized calendars.

## Scheduler

`ReminderService` runs one thread per process, independent of any window. It sleeps until the next reminder, or for at most six hours, and is woken by a change to calendar data or settings, a changed notification permission, wake from sleep, a clock change and a time zone change. It does not poll the database and has no timer per event.

Each evaluation reads one bounded range, expanded by the same code as the calendar views: from two days ago to seven days plus the longest lead time ahead. If a calendar holds too many occurrences for that range, it is shortened.

`reminder_deliveries` records each reminder that was shown, under `{event}@{start}#{minutes}`. A restart, a synchronization or a second evaluation therefore finds it settled, and moving an event creates a new one. `reminder_state` holds the time of the last evaluation and the alerts handed to macOS. Reminders that were already in the past when the feature first ran are not shown.

A reminder that is more than two minutes late, because the Mac slept or dayctl was not running, is shown late while its event has not ended. Otherwise, or with `notifications.missed = "history"`, it is only added to the history. Reminders more than 24 hours late are dropped.

Deleting an event, calendar or account removes its reminders and deliveries through triggers and foreign keys. If evaluation fails, it is tried again after a minute.

macOS answers every notification request. A reminder it refuses, or does not answer for within three seconds, does not count as handed over: one planned ahead is offered again at the next evaluation, and one that is due becomes an in-app alert, or a missed entry in the history when in-app alerts are off. The permission is read again before each evaluation, so a reminder handed over before the permission was withdrawn is shown in the app.

`engine::reconcile` takes the time, the time zone and a `Notifier`, so tests in `reminders/tests.rs` run without a clock, a window or macOS.

## Delivery

| Situation                                               | Shown as           |
| ------------------------------------------------------- | ------------------ |
| Calendar window in front, in-app alerts on              | In-app alert       |
| Any other window or application in front, window closed | macOS notification |
| macOS notifications off or not allowed                  | In-app alert       |
| Both kinds off                                          | History only       |

The choice is made once per reminder, so it never appears twice. Update notices are separate and are not part of the history.

The next 60 reminders within seven days are also handed to macOS, which shows them on time even when dayctl is not running. dayctl replaces or withdraws them when something changes. Changes made elsewhere, such as in Google Calendar, are only noticed while dayctl runs, so a handed-over notification can be out of date after dayctl has been closed for long, and later reminders need dayctl to have been opened. dayctl installs no launch agent or daemon.

Notifications offer Open, Snooze and Dismiss. Sound and Focus follow System Settings; `notifications.sound = false` sends them silently. With `notifications.show_details = false` a notification has neither title nor location. In-app alerts and the history always show the title.

macOS asks for permission only when **Allow notifications** is pressed in Settings. Notifications need the bundled application; `pnpm tauri dev` reports them as unavailable and uses in-app alerts. A test notification says which way it was shown and, for an in-app alert, why.

## Windows and lifecycle

- With `notifications.background` on, closing the calendar window hides it and dayctl keeps running. Otherwise closing it quits, as before.
- Quit and `Cmd+Q` always end the process and keep the usual checks for unsaved edits.
- The Dock icon and a notification bring the window back. Turning the option off while the window is hidden shows it, so dayctl is never left running without a way in.
- While every window is hidden, an edit made to the configuration file in another program applies when a dayctl window is next shown. Changes made in Settings apply at once.
- Opening an event stores the target natively. The calendar window takes it when it is ready and waits while an event is being edited.

## Commands and events

| Command                                                                                    | Purpose                              |
| ------------------------------------------------------------------------------------------ | ------------------------------------ |
| `list_reminders`                                                                           | Active alerts and history            |
| `snooze_reminder`, `dismiss_reminder`                                                      | Act on one alert                     |
| `clear_reminder_history`, `mark_reminders_read`                                            | Edit the history                     |
| `notification_permission`, `request_notification_permission`, `open_notification_settings` | Permission                           |
| `send_test_notification`                                                                   | Show a test without an event         |
| `open_calendar_event`, `take_pending_open`                                                 | Open an event in the calendar window |

`dayctl://reminders-changed` reports a change to alerts, history or permission, and `dayctl://open-event` that a target is waiting. `dayctl://calendar-data-changed` names the window that made the change, which ignores it.
