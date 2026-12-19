ALTER TABLE sync_outbox ADD COLUMN base_payload TEXT;

UPDATE sync_outbox AS o
SET base_payload = (
    SELECT l.provider_payload
    FROM external_event_links l
    WHERE l.event_id = o.event_id
      AND l.account_id = o.account_id
      AND l.calendar_id = o.calendar_id
      AND l.etag = o.base_etag
      AND EXISTS (SELECT 1 FROM calendars c WHERE c.id = l.calendar_id AND c.source = 'google')
      AND json_valid(l.provider_payload)
      AND json_type(l.provider_payload) = 'object'
      AND json_extract(l.provider_payload, '$.id') = l.provider_event_id
      AND json_type(l.provider_payload, '$.iCalUID') = 'text'
      AND length(trim(json_extract(l.provider_payload, '$.iCalUID'))) > 0
      AND json_extract(l.provider_payload, '$.recurrence') IS NULL
)
WHERE o.base_etag IS NOT NULL
  AND length(o.base_etag) > 0;

CREATE TRIGGER sync_outbox_invalidate_base_payload
AFTER UPDATE OF base_etag ON sync_outbox
FOR EACH ROW
WHEN OLD.base_etag IS NOT NEW.base_etag
 AND OLD.base_payload IS NEW.base_payload
 AND NEW.base_payload IS NOT NULL
BEGIN
    UPDATE sync_outbox
    SET base_payload = NULL
    WHERE id = NEW.id;
END;
