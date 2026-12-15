UPDATE events SET title = char(31) WHERE title = '(No title)' AND id IN (
    SELECT event_id FROM external_event_links
    WHERE json_valid(provider_payload)
      AND COALESCE(json_extract(provider_payload, '$.summary'), '') = ''
);

UPDATE sync_outbox SET mutation = json_set(mutation, '$.mutation.event.title', '')
WHERE event_id IN (SELECT id FROM events WHERE title = char(31))
  AND json_valid(mutation)
  AND json_extract(mutation, '$.mutation.event.title') = '(No title)';

UPDATE sync_outbox SET mutation = json_remove(mutation, '$.summary')
WHERE event_id IN (SELECT id FROM events WHERE title = char(31))
  AND json_valid(mutation)
  AND json_extract(mutation, '$.summary') = '(No title)';
