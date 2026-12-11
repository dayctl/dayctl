DROP INDEX one_default_calendar;

ALTER TABLE calendars RENAME TO calendars_provider_v8;
ALTER TABLE accounts RENAME TO accounts_provider_v8;

CREATE TABLE accounts (
    id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    provider TEXT NOT NULL CHECK (provider IN ('google', 'caldav')),
    provider_authority TEXT NOT NULL DEFAULT '',
    provider_subject TEXT NOT NULL,
    email TEXT NOT NULL,
    display_name TEXT,
    status TEXT NOT NULL CHECK (status IN ('connected', 'offline', 'attention', 'revoked')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (provider, provider_authority, provider_subject)
) STRICT;

INSERT INTO accounts (
    id, provider, provider_authority, provider_subject, email, display_name, status, created_at, updated_at
)
SELECT id, provider, '', provider_subject, email, display_name, status, created_at, updated_at
FROM accounts_provider_v8;

CREATE TABLE calendars (
    id TEXT NOT NULL PRIMARY KEY,
    account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,
    provider_calendar_id TEXT,
    source TEXT NOT NULL CHECK (source IN ('local', 'google', 'caldav')),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
    color TEXT NOT NULL CHECK (length(color) BETWEEN 1 AND 32),
    access_level TEXT NOT NULL CHECK (access_level IN ('owner', 'writer', 'reader', 'freeBusyReader')),
    is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
    visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0, 1)),
    sync_enabled INTEGER NOT NULL DEFAULT 1 CHECK (sync_enabled IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK ((source = 'local' AND account_id IS NULL AND provider_calendar_id IS NULL) OR
           (source IN ('google', 'caldav') AND account_id IS NOT NULL AND provider_calendar_id IS NOT NULL)),
    UNIQUE (account_id, provider_calendar_id)
) STRICT;

INSERT INTO calendars (
    id, account_id, provider_calendar_id, source, name, color, access_level,
    is_default, visible, sync_enabled, created_at, updated_at
)
SELECT id, account_id, provider_calendar_id, source, name, color, access_level,
       is_default, visible, sync_enabled, created_at, updated_at
FROM calendars_provider_v8;

CREATE TRIGGER calendars_provider_matches_account_insert
BEFORE INSERT ON calendars
WHEN NEW.source IN ('google', 'caldav')
 AND NOT EXISTS (SELECT 1 FROM accounts WHERE id = NEW.account_id AND provider = NEW.source)
BEGIN
    SELECT RAISE(ABORT, 'calendar provider does not match account provider');
END;

CREATE TRIGGER calendars_provider_matches_account_update
BEFORE UPDATE OF source, account_id ON calendars
WHEN NEW.source IN ('google', 'caldav')
 AND NOT EXISTS (SELECT 1 FROM accounts WHERE id = NEW.account_id AND provider = NEW.source)
BEGIN
    SELECT RAISE(ABORT, 'calendar provider does not match account provider');
END;

CREATE TRIGGER account_provider_immutable_with_calendars
BEFORE UPDATE OF provider ON accounts
WHEN EXISTS (SELECT 1 FROM calendars WHERE account_id = OLD.id)
 AND NEW.provider != OLD.provider
BEGIN
    SELECT RAISE(ABORT, 'account provider cannot change while calendars exist');
END;

DROP TABLE accounts_provider_v8;
DROP TABLE calendars_provider_v8;

CREATE UNIQUE INDEX one_default_calendar ON calendars(is_default) WHERE is_default = 1;
