ALTER TABLE event_series ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;

CREATE TRIGGER event_series_revision
AFTER UPDATE ON event_series
FOR EACH ROW WHEN NEW.revision = OLD.revision
BEGIN
    UPDATE event_series SET revision = revision + 1 WHERE id = NEW.id;
END;

CREATE TRIGGER event_exceptions_revision_insert
AFTER INSERT ON event_exceptions
BEGIN
    UPDATE event_series SET revision = revision + 1 WHERE id = NEW.series_id;
END;

CREATE TRIGGER event_exceptions_revision_update
AFTER UPDATE ON event_exceptions
BEGIN
    UPDATE event_series SET revision = revision + 1 WHERE id = NEW.series_id;
END;

CREATE TRIGGER event_exceptions_revision_delete
AFTER DELETE ON event_exceptions
BEGIN
    UPDATE event_series SET revision = revision + 1 WHERE id = OLD.series_id;
END;
