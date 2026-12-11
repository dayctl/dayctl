DROP TRIGGER event_exceptions_same_calendar;
DROP TRIGGER event_exceptions_immutable;
DROP TRIGGER event_exceptions_remove_override;
DROP TABLE event_exceptions;
DROP TABLE event_series;

CREATE TABLE event_series (
    id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (length(title) > 0),
    location TEXT,
    description TEXT,
    time_kind TEXT NOT NULL CHECK (time_kind IN ('date', 'floating', 'utc', 'zoned')),
    time_zone TEXT,
    starts TEXT NOT NULL,
    duration INTEGER NOT NULL CHECK (duration > 0),
    rule TEXT,
    rdates TEXT NOT NULL,
    exdates TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK ((time_kind = 'zoned') = (time_zone IS NOT NULL)),
    CHECK ((time_kind = 'utc') = (starts GLOB '*Z'))
) STRICT;
CREATE INDEX event_series_calendar ON event_series(calendar_id);

CREATE TABLE event_exceptions (
    series_id TEXT NOT NULL REFERENCES event_series(id) ON DELETE CASCADE,
    position TEXT NOT NULL,
    title TEXT CHECK (length(title) > 0),
    location TEXT,
    description TEXT,
    time_kind TEXT CHECK (time_kind IN ('date', 'floating', 'utc', 'zoned')),
    time_zone TEXT,
    starts TEXT,
    duration INTEGER CHECK (duration > 0),
    PRIMARY KEY (series_id, position),
    CHECK (
        (title IS NULL AND location IS NULL AND description IS NULL AND time_kind IS NULL
         AND time_zone IS NULL AND starts IS NULL AND duration IS NULL)
        OR
        (title IS NOT NULL AND time_kind IS NOT NULL AND starts IS NOT NULL AND duration IS NOT NULL
         AND (time_kind = 'zoned') = (time_zone IS NOT NULL)
         AND (time_kind = 'utc') = (starts GLOB '*Z'))
    )
) STRICT;
