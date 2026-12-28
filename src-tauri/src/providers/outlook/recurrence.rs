use chrono::{NaiveDate, NaiveDateTime, TimeZone, Utc};
use chrono_tz::Tz;
use serde_json::Value;

fn day(name: &str) -> Option<&'static str> {
    Some(match name.to_ascii_lowercase().as_str() {
        "monday" => "MO",
        "tuesday" => "TU",
        "wednesday" => "WE",
        "thursday" => "TH",
        "friday" => "FR",
        "saturday" => "SA",
        "sunday" => "SU",
        _ => return None,
    })
}

fn position(index: &str) -> Option<i8> {
    Some(match index {
        "first" => 1,
        "second" => 2,
        "third" => 3,
        "fourth" => 4,
        "last" => -1,
        _ => return None,
    })
}

pub(super) fn rule(recurrence: &Value, all_day: bool, zone: Tz) -> Option<String> {
    let (pattern, range) = (&recurrence["pattern"], &recurrence["range"]);
    let number = |name: &str| pattern[name].as_u64().filter(|value| *value > 0);
    let days: Vec<&str> = pattern["daysOfWeek"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|name| day(name.as_str()?))
        .collect::<Option<_>>()?;
    let relative = || {
        let position = position(pattern["index"].as_str().unwrap_or("first"))?;
        match days.as_slice() {
            [] => None,
            [only] => Some(format!(";BYDAY={position}{only}")),
            several => Some(format!(";BYDAY={};BYSETPOS={position}", several.join(","))),
        }
    };
    let (frequency, detail) = match pattern["type"].as_str()? {
        "daily" => ("DAILY", String::new()),
        "weekly" if !days.is_empty() => {
            let first = pattern["firstDayOfWeek"].as_str().and_then(day);
            let first = first.map_or_else(String::new, |first| format!(";WKST={first}"));
            ("WEEKLY", format!(";BYDAY={}{first}", days.join(",")))
        }
        "absoluteMonthly" => ("MONTHLY", format!(";BYMONTHDAY={}", number("dayOfMonth")?)),
        "relativeMonthly" => ("MONTHLY", relative()?),
        "absoluteYearly" => (
            "YEARLY",
            format!(
                ";BYMONTH={};BYMONTHDAY={}",
                number("month")?,
                number("dayOfMonth")?
            ),
        ),
        "relativeYearly" => (
            "YEARLY",
            format!(";BYMONTH={}{}", number("month")?, relative()?),
        ),
        _ => return None,
    };
    let interval = match number("interval").unwrap_or(1) {
        1 => String::new(),
        interval => format!(";INTERVAL={interval}"),
    };
    let end = match range["type"].as_str()? {
        "noEnd" => String::new(),
        "numbered" => format!(";COUNT={}", range["numberOfOccurrences"].as_u64()?),
        "endDate" => {
            let last: NaiveDate = range["endDate"].as_str()?.parse().ok()?;
            if all_day {
                format!(";UNTIL={}", last.format("%Y%m%d"))
            } else {
                let last: NaiveDateTime = last.and_hms_opt(23, 59, 59)?;
                let last = zone
                    .from_local_datetime(&last)
                    .latest()?
                    .with_timezone(&Utc);
                format!(";UNTIL={}", last.format("%Y%m%dT%H%M%SZ"))
            }
        }
        _ => return None,
    };
    Some(format!("RRULE:FREQ={frequency}{interval}{detail}{end}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn every_graph_pattern_becomes_a_rule() {
        let zone = chrono_tz::Europe::Prague;
        let forever = json!({"type": "noEnd"});
        for (pattern, range, expected) in [
            (
                json!({"type": "daily", "interval": 2}),
                json!({"type": "numbered", "numberOfOccurrences": 5}),
                "RRULE:FREQ=DAILY;INTERVAL=2;COUNT=5",
            ),
            (
                json!({"type": "weekly", "interval": 1, "daysOfWeek": ["monday", "friday"], "firstDayOfWeek": "sunday"}),
                json!({"type": "endDate", "endDate": "2026-12-31"}),
                "RRULE:FREQ=WEEKLY;BYDAY=MO,FR;WKST=SU;UNTIL=20261231T225959Z",
            ),
            (
                json!({"type": "absoluteMonthly", "interval": 1, "dayOfMonth": 15}),
                forever.clone(),
                "RRULE:FREQ=MONTHLY;BYMONTHDAY=15",
            ),
            (
                json!({"type": "relativeMonthly", "interval": 1, "daysOfWeek": ["tuesday"], "index": "last"}),
                forever.clone(),
                "RRULE:FREQ=MONTHLY;BYDAY=-1TU",
            ),
            (
                json!({"type": "absoluteYearly", "interval": 1, "month": 3, "dayOfMonth": 4}),
                forever.clone(),
                "RRULE:FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=4",
            ),
            (
                json!({"type": "relativeYearly", "interval": 1, "month": 11, "daysOfWeek": ["monday", "tuesday"], "index": "second"}),
                forever.clone(),
                "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=MO,TU;BYSETPOS=2",
            ),
        ] {
            let value = json!({"pattern": pattern, "range": range});
            assert_eq!(rule(&value, false, zone).as_deref(), Some(expected));
        }
        let unknown = json!({"pattern": {"type": "lunar"}, "range": forever});
        assert_eq!(rule(&unknown, false, zone), None);
    }
}
