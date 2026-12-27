use chrono::{DateTime, TimeDelta, Utc};

use super::plan::Upcoming;

const HORIZON: TimeDelta = TimeDelta::hours(24);

#[derive(Debug, PartialEq)]
pub struct Countdown {
    pub text: String,
    pub changes_at: DateTime<Utc>,
}

pub fn next(events: &[Upcoming], now: DateTime<Utc>) -> Option<Countdown> {
    let start = events
        .iter()
        .filter(|event| !event.all_day && event.start > now)
        .map(|event| event.start)
        .min()?;
    let left = start - now;

    if left > HORIZON {
        return Some(Countdown {
            text: String::new(),
            changes_at: start - HORIZON,
        });
    }
    let minutes = (left + TimeDelta::seconds(59)).num_minutes().max(1);
    let (text, floor) = if minutes >= 60 {
        (format!("{} h", minutes / 60), minutes / 60 * 60 - 1)
    } else {
        (format!("{minutes} min"), minutes - 1)
    };

    Some(Countdown {
        text,
        changes_at: start - TimeDelta::minutes(floor),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(text: &str) -> DateTime<Utc> {
        DateTime::parse_from_rfc3339(text).unwrap().to_utc()
    }

    fn event(start: &str, all_day: bool) -> Upcoming {
        Upcoming {
            event_id: String::new(),
            calendar_id: String::new(),
            title: String::new(),
            location: None,
            all_day,
            starts_at: start.to_owned(),
            ends_at: start.to_owned(),
            start: at(start),
            end: at(start),
            reminders: Vec::new(),
            synced: false,
        }
    }

    #[test]
    fn counts_down_to_the_next_timed_event_and_says_when_the_text_changes() {
        let events = [
            event("2026-12-28T08:00:00Z", true),
            event("2026-12-28T09:00:00Z", false),
            event("2026-12-28T07:00:00Z", false),
        ];

        for (now, text, changes_at) in [
            ("2026-12-27T08:00:00Z", "23 h", "2026-12-27T08:01:00Z"),
            ("2026-12-28T07:00:00Z", "2 h", "2026-12-28T07:01:00Z"),
            ("2026-12-28T07:01:00Z", "1 h", "2026-12-28T08:01:00Z"),
            ("2026-12-28T08:01:00Z", "59 min", "2026-12-28T08:02:00Z"),
            ("2026-12-28T08:01:30Z", "59 min", "2026-12-28T08:02:00Z"),
            ("2026-12-28T08:59:30Z", "1 min", "2026-12-28T09:00:00Z"),
        ] {
            let found = next(&events, at(now)).unwrap();
            assert_eq!(
                (found.text.as_str(), found.changes_at),
                (text, at(changes_at)),
                "{now}"
            );
        }
        assert_eq!(next(&events, at("2026-12-28T09:00:00Z")), None);
        assert_eq!(next(&events, at("2026-12-26T09:00:00Z")).unwrap().text, "");
    }
}
