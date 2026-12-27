use chrono::{DateTime, NaiveDate, Utc};
use chrono_tz::Tz;

use super::plan::Upcoming;
use super::settings::Settings;

#[derive(Clone, Debug, Hash, PartialEq)]
pub struct Alert {
    pub id: String,
    pub title: String,
    pub body: String,
    pub sound: bool,
    pub at: Option<DateTime<Utc>>,
}

pub fn alert(
    id: &str,
    event: &Upcoming,
    at: Option<DateTime<Utc>>,
    shown_at: DateTime<Utc>,
    settings: &Settings,
    viewer: Tz,
) -> Alert {
    let time = describe_time(event, shown_at, settings.twelve_hour, viewer);
    let location = event
        .location
        .as_deref()
        .filter(|location| settings.details && !location.trim().is_empty());

    Alert {
        id: id.to_owned(),
        title: if !settings.details {
            "Upcoming event".to_owned()
        } else if event.title.trim().is_empty() {
            "(No title)".to_owned()
        } else {
            event.title.clone()
        },
        body: match location {
            Some(location) => format!("{time}\n{location}"),
            None => time,
        },
        sound: settings.sound,
        at,
    }
}

fn describe_time(
    event: &Upcoming,
    shown_at: DateTime<Utc>,
    twelve_hour: bool,
    viewer: Tz,
) -> String {
    let start = event.start.with_timezone(&viewer);
    let day = NaiveDate::parse_from_str(&event.starts_at, "%Y-%m-%d")
        .ok()
        .filter(|_| event.all_day)
        .unwrap_or_else(|| start.date_naive());
    let today = shown_at.with_timezone(&viewer).date_naive();
    let day = match (day - today).num_days() {
        0 => "Today".to_owned(),
        1 => "Tomorrow".to_owned(),
        _ => day.format("%A, %-d %B").to_string(),
    };

    if event.all_day {
        return format!("{day}, all day");
    }
    let time = start.format(if twelve_hour { "%-I:%M %p" } else { "%H:%M" });

    format!("{day} at {time}")
}
