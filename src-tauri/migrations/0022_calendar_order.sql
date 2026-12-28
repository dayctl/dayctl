ALTER TABLE calendars ADD COLUMN position INTEGER CHECK (position >= 0);
