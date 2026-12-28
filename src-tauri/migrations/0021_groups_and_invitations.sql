CREATE TABLE calendar_groups (
    id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
    position INTEGER NOT NULL,
    collapsed INTEGER NOT NULL DEFAULT 0 CHECK (collapsed IN (0, 1)),
    visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0, 1))
) STRICT;

CREATE TABLE calendar_group_members (
    calendar_id TEXT NOT NULL PRIMARY KEY REFERENCES calendars(id) ON DELETE CASCADE,
    group_id TEXT NOT NULL REFERENCES calendar_groups(id) ON DELETE CASCADE
) STRICT;
CREATE INDEX calendar_group_members_group ON calendar_group_members(group_id);

CREATE TABLE account_permissions (
    account_id TEXT NOT NULL PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    manages_calendars INTEGER NOT NULL DEFAULT 0 CHECK (manages_calendars IN (0, 1)),
    scheduling_addresses TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(scheduling_addresses))
) STRICT;

CREATE TABLE event_responses (
    event_id TEXT NOT NULL PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
    whole_series INTEGER NOT NULL CHECK (whole_series IN (0, 1)),
    response TEXT NOT NULL CHECK (response IN ('accepted', 'tentative', 'declined')),
    notify INTEGER NOT NULL CHECK (notify IN (0, 1)),
    base_payload TEXT NOT NULL CHECK (json_valid(base_payload)),
    status TEXT NOT NULL CHECK (status IN ('pending', 'outdated', 'failed')),
    created_at TEXT NOT NULL
) STRICT;

CREATE TABLE imported_events (
    calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
    uid TEXT NOT NULL CHECK (length(uid) BETWEEN 1 AND 1024),
    event_id TEXT NOT NULL,
    PRIMARY KEY (calendar_id, uid)
) STRICT;
CREATE INDEX imported_events_event ON imported_events(event_id);
