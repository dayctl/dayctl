CREATE TABLE event_series (
    event_id TEXT NOT NULL PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
    time_zone TEXT,
    rule TEXT,
    rdates TEXT NOT NULL,
    exdates TEXT NOT NULL
) STRICT;

CREATE TABLE event_exceptions (
    series_id TEXT NOT NULL REFERENCES event_series(event_id) ON DELETE CASCADE,
    position TEXT NOT NULL,
    event_id TEXT UNIQUE REFERENCES events(id) ON DELETE CASCADE,
    time_zone TEXT,
    PRIMARY KEY (series_id, position),
    CHECK (event_id IS NULL OR event_id != series_id)
) STRICT;

CREATE TRIGGER event_exceptions_same_calendar
BEFORE INSERT ON event_exceptions
WHEN NEW.event_id IS NOT NULL AND (
    (SELECT calendar_id FROM events WHERE id = NEW.event_id) IS NOT
    (SELECT calendar_id FROM events WHERE id = NEW.series_id)
    OR EXISTS (SELECT 1 FROM event_series WHERE event_id = NEW.event_id)
)
BEGIN
    SELECT RAISE(ABORT, 'exception does not belong to series');
END;

CREATE TRIGGER event_exceptions_immutable
BEFORE UPDATE ON event_exceptions
BEGIN
    SELECT RAISE(ABORT, 'exceptions are replaced, not updated');
END;

CREATE TRIGGER event_exceptions_remove_override
AFTER DELETE ON event_exceptions
WHEN OLD.event_id IS NOT NULL
BEGIN
    DELETE FROM events WHERE id = OLD.event_id;
END;
