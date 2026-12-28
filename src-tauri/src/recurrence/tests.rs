mod boundaries;
mod daylight_saving;
mod exceptions;
mod patterns;

use chrono::{DateTime, NaiveDate, NaiveDateTime};
use chrono_tz::Tz;

use super::*;

fn local(text: &str) -> NaiveDateTime {
    NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M").unwrap()
}

fn date(text: &str) -> NaiveDate {
    text.parse().unwrap()
}

fn zoned(name: &str) -> Zone {
    match name {
        "UTC" => Zone::Utc,
        name => Zone::named(name).unwrap(),
    }
}

fn timed(start: &str, zone: &str) -> Schedule {
    Schedule::Timed {
        start: local(start),
        zone: zoned(zone),
        seconds: 3_600,
    }
}

fn window(start: &str, end: &str, viewer: Tz) -> Window {
    let instant = |text: &str| {
        DateTime::parse_from_rfc3339(&format!("{text}T00:00:00Z"))
            .unwrap()
            .to_utc()
    };
    Window {
        start: instant(start),
        end: instant(end),
        viewer,
    }
}

fn rule(text: &str) -> Recurrence {
    Recurrence {
        rule: Some(text.to_owned()),
        ..Default::default()
    }
}

fn run(schedule: Schedule, recurrence: &Recurrence, from: &str, to: &str) -> Vec<Occurrence> {
    let window = window(from, to, chrono_tz::UTC);
    expand(&schedule, recurrence, &[], &window, &Limits::default()).unwrap()
}

fn days(schedule: Schedule, text: &str, from: &str, to: &str) -> Vec<String> {
    run(schedule, &rule(text), from, to)
        .iter()
        .map(|item| item.position.date().to_string())
        .collect()
}

fn all_day(start: &str, days: u32) -> Schedule {
    Schedule::AllDay {
        start: date(start),
        days,
    }
}
