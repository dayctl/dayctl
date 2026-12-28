use super::csv;
use super::table;
use crate::database::{Error, Result};
use crate::events::portable::{self, PortableItem};
use crate::providers::icalendar::{self, CalendarResource};
use chrono_tz::Tz;
use rusqlite::{Connection, OptionalExtension};

#[derive(Clone, Copy, Debug, serde::Deserialize, Eq, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Format {
    Ics,
    Csv,
}

impl Format {
    pub(super) const fn extension(self) -> &'static str {
        match self {
            Self::Ics => "ics",
            Self::Csv => "csv",
        }
    }
}

pub(super) struct Exported {
    pub(super) name: String,
    pub(super) content: Vec<u8>,
    pub(super) count: usize,
    pub(super) skipped: usize,
    pub(super) unsent: usize,
}

pub(super) fn export(
    connection: &Connection,
    calendar_id: &str,
    format: Format,
    viewer: Tz,
) -> Result<Exported> {
    let (name, unsent): (String, usize) = connection
        .query_row(
            "SELECT name, (SELECT count(*) FROM sync_outbox WHERE calendar_id = ?1)
             FROM calendars WHERE id = ?1",
            [calendar_id],
            |row| {
                Ok((
                    row.get(0)?,
                    usize::try_from(row.get::<_, i64>(1)?).unwrap_or(0),
                ))
            },
        )
        .optional()?
        .ok_or(Error::NotFound)?;
    let items = portable::gather(connection, calendar_id)?;
    let (content, skipped) = match format {
        Format::Ics => icalendar::export(&name, &items, chrono::Utc::now())
            .map_err(|_| Error::Invalid("This calendar could not be exported."))?,
        Format::Csv => {
            let mut rows = vec![table::HEADERS.map(str::to_owned).to_vec()];
            let mut skipped = 0;
            for item in &items {
                match item {
                    PortableItem::Event(portable) => rows.push(table::row(portable, viewer)),
                    PortableItem::Resource(ical) => {
                        let found = CalendarResource::parse(ical)
                            .and_then(|parsed| parsed.portable(viewer));
                        match found {
                            Ok(found) => {
                                rows.extend(found.iter().map(|item| table::row(item, viewer)));
                            }
                            Err(_) => skipped += 1,
                        }
                    }
                }
            }
            (csv::write(&rows).into_bytes(), skipped)
        }
    };
    Ok(Exported {
        name,
        count: items.len() - skipped,
        content,
        skipped,
        unsent,
    })
}
