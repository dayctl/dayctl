
CREATE TABLE events_v3 (
    id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    all_day INTEGER NOT NULL CHECK (all_day IN (0, 1)),
    start_date TEXT,
    end_date TEXT,
    starts_at TEXT,
    ends_at TEXT,
    location TEXT,
    description TEXT,
    recurrence TEXT,
    provider_data TEXT,
    deleted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (
        (all_day = 1 AND start_date IS NOT NULL AND end_date IS NOT NULL
         AND end_date > start_date AND starts_at IS NULL AND ends_at IS NULL)
        OR
        (all_day = 0 AND starts_at IS NOT NULL AND ends_at IS NOT NULL
         AND ends_at >= starts_at AND start_date IS NULL AND end_date IS NULL)
    )
) STRICT;

INSERT INTO events_v3 (
    id, calendar_id, title, all_day, start_date, end_date, starts_at, ends_at,
    location, description, recurrence, provider_data, deleted_at, created_at, updated_at
)
SELECT id, calendar_id, iif(title = char(31), '', title), all_day, start_date, end_date,
       starts_at, ends_at, location, description, recurrence, provider_data, deleted_at,
       created_at, updated_at
FROM events;

DROP TABLE events;
ALTER TABLE events_v3 RENAME TO events;

CREATE INDEX events_calendar_start_date ON events(calendar_id, start_date, end_date);
CREATE INDEX events_calendar_starts_at ON events(calendar_id, starts_at, ends_at);
