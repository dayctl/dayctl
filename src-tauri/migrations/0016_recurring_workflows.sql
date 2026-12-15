ALTER TABLE sync_outbox ADD COLUMN progress TEXT;

CREATE TABLE series_masters (
    calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
    provider_event_id TEXT NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY (calendar_id, provider_event_id)
) STRICT;
