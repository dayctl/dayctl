use rusqlite::{Connection, types::Type};
use time::OffsetDateTime;

use super::model::{AccessLevel, Calendar, CalendarSource, RenameScope};
use crate::database::Result;

macro_rules! select {
    () => {
        "SELECT c.id, c.name, c.color, c.source, c.access_level, c.visible, c.is_default,
           c.account_id, a.email, c.rename_scope, c.pending_name IS NOT NULL, c.rename_failed,
           COALESCE(p.manages_calendars, 0), g.id, COALESCE(g.visible, 1), c.sync_enabled
         FROM calendars c LEFT JOIN accounts a ON a.id = c.account_id
         LEFT JOIN account_permissions p ON p.account_id = c.account_id
         LEFT JOIN calendar_group_members m ON m.calendar_id = c.id
         LEFT JOIN calendar_groups g ON g.id = m.group_id"
    };
}

mod external;
mod presentation;
mod renames;
pub use external::{discard_inaccessible, discovered, sync_external};
pub(crate) use presentation::ensure_default_calendar;
pub(super) use presentation::validate_name;
pub use presentation::{create_local, delete_local, update_local, update_presentation};
pub use renames::{confirm_rename, pending_renames, reject_rename};

pub fn list(connection: &mut Connection) -> Result<Vec<Calendar>> {
    let mut statement = connection.prepare(concat!(
        select!(),
        " WHERE c.source = 'local' OR c.sync_enabled = 1
           OR EXISTS(SELECT 1 FROM sync_outbox o WHERE o.calendar_id = c.id)
           OR EXISTS(SELECT 1 FROM sync_conflicts f WHERE f.calendar_id = c.id)
         ORDER BY c.position IS NULL, c.position, c.source, a.email, c.name COLLATE NOCASE"
    ))?;
    statement
        .query_map([], read)?
        .collect::<rusqlite::Result<_>>()
        .map_err(Into::into)
}

fn format_timestamp(value: OffsetDateTime) -> String {
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        value.year(),
        u8::from(value.month()),
        value.day(),
        value.hour(),
        value.minute(),
        value.second(),
        value.millisecond()
    )
}

fn read(row: &rusqlite::Row) -> rusqlite::Result<Calendar> {
    let source: String = row.get(3)?;
    let source = CalendarSource::from_db(&source).ok_or_else(|| {
        rusqlite::Error::FromSqlConversionFailure(3, Type::Text, "invalid calendar source".into())
    })?;
    let can_rename = source.can_rename() || row.get(12)?;
    let can_move_events = source.can_move_events();
    let access_lost = source != CalendarSource::Local && !row.get::<_, bool>(15)?;
    let level: String = row.get(4)?;
    let access_level = AccessLevel::from_provider(&level).ok_or_else(|| {
        rusqlite::Error::FromSqlConversionFailure(
            4,
            Type::Text,
            "invalid calendar access level".into(),
        )
    })?;
    Ok(Calendar {
        id: row.get(0)?,
        name: row.get(1)?,
        color: row.get(2)?,
        source,
        access_level,
        visible: row.get(5)?,
        is_default: row.get(6)?,
        account_id: row.get(7)?,
        account_email: row.get(8)?,
        rename_scope: row
            .get::<_, Option<String>>(9)?
            .as_deref()
            .and_then(RenameScope::from_db)
            .filter(|_| can_rename),
        rename_pending: row.get(10)?,
        rename_failed: row.get(11)?,
        can_move_events,
        group_id: row.get(13)?,
        group_visible: row.get(14)?,
        access_lost,
    })
}

#[cfg(test)]
mod tests;
