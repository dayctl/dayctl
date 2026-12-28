use super::Fixture;

impl Fixture {
    pub fn placement(&self) -> (String, String, i64) {
        self.database
            .with(|connection| {
                Ok(connection.query_row(
                    "SELECT e.calendar_id, l.calendar_id, (SELECT count(*) FROM sync_outbox)
                     FROM events e JOIN external_event_links l ON l.event_id = e.id WHERE e.id = ?1",
                    [&self.event],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
                )?)
            })
            .unwrap()
    }

    pub fn count(&self, sql: &str) -> i64 {
        self.database
            .with(|connection| Ok(connection.query_row(sql, [], |row| row.get(0))?))
            .unwrap()
    }

    pub(crate) fn sent(&self, wanted: &str) -> bool {
        self.seen
            .lock()
            .unwrap()
            .iter()
            .any(|(method, _)| method == wanted)
    }
}
