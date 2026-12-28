use super::super::xml::{APPLE, CALDAV, DAV, Entry};
use crate::calendars::model::{AccessLevel, RenameScope};
use crate::providers::ProviderCalendar;
use reqwest::Url;

pub(super) fn holds_events(entry: &Entry<'_, '_>) -> bool {
    let is_calendar = entry.prop(DAV, "resourcetype").is_some_and(|kind| {
        kind.children()
            .any(|node| node.has_tag_name((CALDAV, "calendar")))
    });
    let events = entry
        .prop(CALDAV, "supported-calendar-component-set")
        .is_none_or(|set| {
            set.children()
                .any(|node| node.attribute("name") == Some("VEVENT"))
        });

    is_calendar && events
}

pub(super) fn calendar(entry: &Entry<'_, '_>, url: &Url) -> ProviderCalendar {
    let writable = entry
        .prop(DAV, "current-user-privilege-set")
        .is_some_and(|set| {
            set.descendants().any(|node| {
                node.has_tag_name((DAV, "write"))
                    || node.has_tag_name((DAV, "write-content"))
                    || node.has_tag_name((DAV, "all"))
            })
        });
    let name = entry
        .text(DAV, "displayname")
        .map(|name| name.trim().chars().take(200).collect())
        .unwrap_or_else(|| "Calendar".to_owned());

    ProviderCalendar {
        provider_calendar_id: url.to_string(),
        name,
        access_level: if writable {
            AccessLevel::Writer
        } else {
            AccessLevel::Reader
        },
        rename_scope: writable.then_some(RenameScope::Shared),
        color: entry
            .text(APPLE, "calendar-color")
            .and_then(|color| color.trim().get(..7).map(str::to_owned)),
    }
}
