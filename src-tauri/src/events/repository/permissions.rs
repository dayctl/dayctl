use super::find;
use crate::database::{Error, Result};
use rusqlite::{Connection, OptionalExtension};

pub(super) fn ensure_writable_calendar(connection: &Connection, calendar_id: &str) -> Result<()> {
    match connection.query_row(
        "SELECT access_level FROM calendars WHERE id = ?1 AND source IN ('local', 'google', 'caldav') AND access_level IN ('owner', 'writer')",
        [calendar_id],
        |row| row.get::<_, String>(0),
    ) {
        Ok(_) => Ok(()),
        Err(rusqlite::Error::QueryReturnedNoRows) => {
            Err(Error::Invalid("Calendar is not writable."))
        }
        Err(error) => Err(error.into()),
    }
}

pub(super) fn ensure_editable_event(connection: &Connection, id: &str) -> Result<()> {
    if find(connection, id)?.read_only {
        return Err(Error::Invalid(
            "This event can only be changed in the calendar it comes from.",
        ));
    }
    Ok(())
}

pub fn calendar_id_for_event(connection: &Connection, id: &str) -> Result<String> {
    connection
        .query_row(
            "SELECT calendar_id FROM events WHERE id = ?1",
            [id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or(Error::NotFound)
}
