ALTER TABLE calendars ADD COLUMN remote_name TEXT;
ALTER TABLE calendars ADD COLUMN pending_name TEXT CHECK (pending_name IS NULL OR length(pending_name) BETWEEN 1 AND 200);
ALTER TABLE calendars ADD COLUMN rename_scope TEXT CHECK (rename_scope IS NULL OR rename_scope IN ('shared', 'personal'));
ALTER TABLE calendars ADD COLUMN rename_failed INTEGER NOT NULL DEFAULT 0 CHECK (rename_failed IN (0, 1));

UPDATE calendars SET remote_name = name WHERE source != 'local';
UPDATE calendars SET rename_scope = 'shared' WHERE source = 'caldav' AND access_level IN ('owner', 'writer');
