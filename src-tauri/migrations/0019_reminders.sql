CREATE TABLE event_reminders (
    owner TEXT NOT NULL PRIMARY KEY,
    minutes TEXT NOT NULL CHECK (json_valid(minutes))
) STRICT;

CREATE TABLE reminder_deliveries (
    id TEXT NOT NULL PRIMARY KEY,
    event_id TEXT NOT NULL,
    calendar_id TEXT REFERENCES calendars(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    all_day INTEGER NOT NULL CHECK (all_day IN (0, 1)),
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    remind_at INTEGER NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('delivered', 'missed', 'snoozed', 'dismissed')),
    in_app INTEGER NOT NULL CHECK (in_app IN (0, 1)),
    snoozed_until INTEGER,
    unread INTEGER NOT NULL DEFAULT 1 CHECK (unread IN (0, 1)),
    hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),
    CHECK ((state = 'snoozed') = (snoozed_until IS NOT NULL))
) STRICT;
CREATE INDEX reminder_deliveries_remind_at ON reminder_deliveries(remind_at);
CREATE INDEX reminder_deliveries_calendar ON reminder_deliveries(calendar_id);
CREATE INDEX reminder_deliveries_event ON reminder_deliveries(event_id);

CREATE TABLE reminder_state (
    id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
    evaluated_at INTEGER NOT NULL,
    registered TEXT NOT NULL CHECK (json_valid(registered))
) STRICT;

CREATE TABLE calendar_default_reminders (
    calendar_id TEXT NOT NULL PRIMARY KEY REFERENCES calendars(id) ON DELETE CASCADE,
    reminders TEXT NOT NULL CHECK (json_valid(reminders))
) STRICT;

CREATE TRIGGER events_remove_reminders
AFTER DELETE ON events
BEGIN
    DELETE FROM event_reminders
    WHERE owner = OLD.id OR (owner > OLD.id || '/' AND owner < OLD.id || '0');
    DELETE FROM reminder_deliveries
    WHERE event_id = OLD.id OR (event_id > OLD.id || '/' AND event_id < OLD.id || '0');
END;

CREATE TRIGGER event_series_remove_reminders
AFTER DELETE ON event_series
BEGIN
    DELETE FROM event_reminders
    WHERE owner = OLD.id OR (owner > OLD.id || '/' AND owner < OLD.id || '0');
    DELETE FROM reminder_deliveries
    WHERE event_id = OLD.id OR (event_id > OLD.id || '/' AND event_id < OLD.id || '0');
END;

CREATE TRIGGER calendars_remove_reminders
AFTER DELETE ON calendars
BEGIN
    DELETE FROM event_reminders WHERE owner > OLD.id || '/' AND owner < OLD.id || '0';
END;
