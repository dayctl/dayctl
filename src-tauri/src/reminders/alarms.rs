use serde_json::Value;

use super::store::accepted;

const MINUTES_PER_DAY: i64 = 24 * 60;

pub fn google(reminders: &Value, defaults: Option<&Value>) -> Option<Vec<i32>> {
    let overrides = if reminders["useDefault"].as_bool() == Some(true) {
        defaults?
    } else {
        &reminders["overrides"]
    };
    let minutes = overrides
        .as_array()?
        .iter()
        .filter(|entry| entry["method"] == "popup")
        .filter_map(|entry| entry["minutes"].as_i64());

    supported(minutes)
}

pub fn icalendar(resource: &str) -> Option<Vec<i32>> {
    let unfolded = resource
        .replace("\r\n ", "")
        .replace("\r\n\t", "")
        .replace("\n ", "")
        .replace("\n\t", "");
    let mut path: Vec<String> = Vec::new();
    let mut events: Vec<(bool, Vec<i64>)> = Vec::new();
    let mut trigger = None;
    let mut displayed = false;

    for line in unfolded.lines() {
        let Some((head, value)) = line.split_once(':') else {
            continue;
        };
        let mut parts = head.split(';');
        let name = parts.next().unwrap_or_default().to_ascii_uppercase();
        let value = value.trim();

        match name.as_str() {
            "BEGIN" => {
                let component = value.to_ascii_uppercase();
                if component == "VEVENT" {
                    events.push((false, Vec::new()));
                }
                if component == "VALARM" {
                    (trigger, displayed) = (None, false);
                }
                path.push(component);
            }
            "END" => {
                if path.pop().as_deref() == Some("VALARM")
                    && path.last().is_some_and(|parent| parent == "VEVENT")
                    && displayed
                    && let (Some(minutes), Some((_, alarms))) = (trigger, events.last_mut())
                {
                    alarms.push(minutes);
                }
            }
            "RECURRENCE-ID" if path.last().is_some_and(|parent| parent == "VEVENT") => {
                if let Some(event) = events.last_mut() {
                    event.0 = true;
                }
            }
            "ACTION" => displayed = ["DISPLAY", "AUDIO"].contains(&value),
            "TRIGGER" => {
                let relative = parts.all(|parameter| {
                    let parameter = parameter.to_ascii_uppercase();
                    parameter != "RELATED=END" && parameter != "VALUE=DATE-TIME"
                });
                trigger = relative.then(|| minutes_before(value)).flatten();
            }
            _ => {}
        }
    }

    let master = events.into_iter().find(|(exception, _)| !exception)?;

    supported(master.1.into_iter())
}

fn minutes_before(duration: &str) -> Option<i64> {
    let (before, rest) = match duration.strip_prefix('-') {
        Some(rest) => (true, rest),
        None => (false, duration.strip_prefix('+').unwrap_or(duration)),
    };
    let mut seconds = 0_i64;
    let mut digits = String::new();

    for symbol in rest.strip_prefix('P')?.chars() {
        if symbol.is_ascii_digit() {
            digits.push(symbol);
            continue;
        }
        if symbol == 'T' && digits.is_empty() {
            continue;
        }
        let unit = match symbol {
            'W' => 7 * MINUTES_PER_DAY * 60,
            'D' => MINUTES_PER_DAY * 60,
            'H' => 60 * 60,
            'M' => 60,
            'S' => 1,
            _ => return None,
        };
        let amount: i64 = std::mem::take(&mut digits).parse().ok()?;
        seconds = seconds.checked_add(amount.checked_mul(unit)?)?;
    }
    let minutes = seconds / 60;

    digits
        .is_empty()
        .then_some(if before { minutes } else { -minutes })
}

fn supported(minutes: impl Iterator<Item = i64>) -> Option<Vec<i32>> {
    let mut minutes: Vec<i32> = minutes
        .filter_map(|value| i32::try_from(value).ok())
        .filter(|value| accepted(*value))
        .collect();

    minutes.sort_unstable();
    minutes.dedup();

    (!minutes.is_empty()).then_some(minutes)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn reads_popup_overrides_and_ignores_email() {
        let reminders = json!({
            "useDefault": false,
            "overrides": [
                { "method": "popup", "minutes": 30 },
                { "method": "email", "minutes": 60 },
                { "method": "popup", "minutes": 10 },
            ],
        });

        assert_eq!(google(&reminders, None), Some(vec![10, 30]));
    }

    #[test]
    fn follows_the_calendar_defaults_only_when_the_event_asks_for_them() {
        let defaults = json!([{ "method": "popup", "minutes": 15 }]);

        assert_eq!(
            google(&json!({ "useDefault": true }), Some(&defaults)),
            Some(vec![15])
        );
        assert_eq!(google(&json!({ "useDefault": true }), None), None);
        assert_eq!(
            google(&json!({ "useDefault": false }), Some(&defaults)),
            None
        );
    }

    #[test]
    fn reads_relative_alarms_of_the_master_event() {
        let resource = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nRECURRENCE-ID:20261228T090000Z\r\n\
            BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT5M\r\nEND:VALARM\r\nEND:VEVENT\r\n\
            BEGIN:VEVENT\r\n\
            BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER;RELATED=START:-PT1H\r\n 30M\r\nEND:VALARM\r\n\
            BEGIN:VALARM\r\nACTION:AUDIO\r\nTRIGGER:-P1DT2H\r\nEND:VALARM\r\n\
            BEGIN:VALARM\r\nACTION:EMAIL\r\nTRIGGER:-PT3M\r\nEND:VALARM\r\n\
            BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER;RELATED=END:-PT4M\r\nEND:VALARM\r\n\
            BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER;VALUE=DATE-TIME:20261227T090000Z\r\n\
            END:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

        assert_eq!(icalendar(resource), Some(vec![90, 1560]));
    }

    #[test]
    fn reads_alarms_after_the_start_as_negative_offsets() {
        assert_eq!(minutes_before("PT9H"), Some(-540));
        assert_eq!(minutes_before("PT0S"), Some(0));
        assert_eq!(minutes_before("-P1W"), Some(10080));
        assert_eq!(minutes_before("-PT"), Some(0));
        assert_eq!(minutes_before("tomorrow"), None);
    }
}
