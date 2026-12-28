CREATE TABLE accounts_v20 (
    id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    provider TEXT NOT NULL CHECK (provider IN ('google', 'caldav', 'outlook', 'ics')),
    provider_authority TEXT NOT NULL DEFAULT '',
    provider_subject TEXT NOT NULL,
    email TEXT NOT NULL,
    display_name TEXT,
    status TEXT NOT NULL CHECK (status IN ('connected', 'offline', 'attention', 'revoked')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (provider, provider_authority, provider_subject)
) STRICT;

INSERT INTO accounts_v20 (
    id, provider, provider_authority, provider_subject, email, display_name, status, created_at, updated_at
)
SELECT id, provider, provider_authority, provider_subject, email, display_name, status, created_at, updated_at
FROM accounts;

CREATE TABLE calendars_v20 (
    id TEXT NOT NULL PRIMARY KEY,
    account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,
    provider_calendar_id TEXT,
    source TEXT NOT NULL CHECK (source IN ('local', 'google', 'caldav', 'outlook', 'ics')),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
    color TEXT NOT NULL CHECK (length(color) BETWEEN 1 AND 32),
    access_level TEXT NOT NULL CHECK (access_level IN ('owner', 'writer', 'reader', 'freeBusyReader')),
    is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
    visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0, 1)),
    sync_enabled INTEGER NOT NULL DEFAULT 1 CHECK (sync_enabled IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    remote_name TEXT,
    pending_name TEXT CHECK (pending_name IS NULL OR length(pending_name) BETWEEN 1 AND 200),
    rename_scope TEXT CHECK (rename_scope IS NULL OR rename_scope IN ('shared', 'personal')),
    rename_failed INTEGER NOT NULL DEFAULT 0 CHECK (rename_failed IN (0, 1)),
    CHECK ((source = 'local' AND account_id IS NULL AND provider_calendar_id IS NULL) OR
           (source != 'local' AND account_id IS NOT NULL AND provider_calendar_id IS NOT NULL)),
    UNIQUE (account_id, provider_calendar_id)
) STRICT;

INSERT INTO calendars_v20 (
    id, account_id, provider_calendar_id, source, name, color, access_level,
    is_default, visible, sync_enabled, created_at, updated_at,
    remote_name, pending_name, rename_scope, rename_failed
)
SELECT id, account_id, provider_calendar_id, source, name, color, access_level,
       is_default, visible, sync_enabled, created_at, updated_at,
       remote_name, pending_name, rename_scope, rename_failed
FROM calendars;

DROP TABLE calendars;
DROP TABLE accounts;
ALTER TABLE accounts_v20 RENAME TO accounts;
ALTER TABLE calendars_v20 RENAME TO calendars;

CREATE UNIQUE INDEX one_default_calendar ON calendars(is_default) WHERE is_default = 1;

CREATE TRIGGER calendars_provider_matches_account_insert
BEFORE INSERT ON calendars
WHEN NEW.source != 'local'
 AND NOT EXISTS (SELECT 1 FROM accounts WHERE id = NEW.account_id AND provider = NEW.source)
BEGIN
    SELECT RAISE(ABORT, 'calendar provider does not match account provider');
END;

CREATE TRIGGER calendars_provider_matches_account_update
BEFORE UPDATE OF source, account_id ON calendars
WHEN NEW.source != 'local'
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

CREATE TRIGGER calendars_remove_reminders
AFTER DELETE ON calendars
BEGIN
    DELETE FROM event_reminders WHERE owner > OLD.id || '/' AND owner < OLD.id || '0';
END;
