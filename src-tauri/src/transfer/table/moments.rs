use super::mapping::DateOrder;
use chrono::{DateTime, NaiveDate, NaiveDateTime, NaiveTime, Utc};

pub(super) fn numbers(text: &str) -> Option<[u32; 3]> {
    let date = text.trim().split([' ', 'T']).next()?;
    let mut parts = date.split(['/', '.', '-']).filter(|part| !part.is_empty());
    let found = [
        parts.next()?.parse().ok()?,
        parts.next()?.parse().ok()?,
        parts.next()?.parse().ok()?,
    ];
    parts.next().is_none().then_some(found)
}

pub(super) fn date(text: &str, order: DateOrder) -> Option<NaiveDate> {
    let [first, second, third] = numbers(text)?;
    if first > 31 {
        return NaiveDate::from_ymd_opt(first.try_into().ok()?, second, third);
    }
    let year = if third < 100 { third + 2000 } else { third };
    let (day, month) = match order {
        DateOrder::DayFirst => (first, second),
        DateOrder::MonthFirst => (second, first),
    };
    NaiveDate::from_ymd_opt(year.try_into().ok()?, month, day)
}

pub(super) fn time(text: &str) -> Option<NaiveTime> {
    let text = text.trim().to_ascii_uppercase();
    ["%H:%M", "%H:%M:%S", "%I:%M %p", "%I:%M:%S %p", "%I:%M%p"]
        .iter()
        .find_map(|format| NaiveTime::parse_from_str(&text, format).ok())
}

pub(super) enum Moment {
    Date(NaiveDate),
    Local(NaiveDateTime),
    Instant(DateTime<Utc>),
}

pub(super) fn moment(day: &str, clock: &str, order: DateOrder) -> Option<Moment> {
    let day = day.trim();
    if let Ok(instant) = DateTime::parse_from_rfc3339(day) {
        return Some(Moment::Instant(instant.with_timezone(&Utc)));
    }
    let date = date(day, order)?;
    let clock = clock.trim();
    let clock = if clock.is_empty() {
        day.split_once([' ', 'T'])
            .map(|(_, rest)| rest.trim())
            .filter(|rest| !rest.is_empty())
    } else {
        Some(clock)
    };
    match clock {
        Some(clock) => Some(Moment::Local(date.and_time(time(clock)?))),
        None => Some(Moment::Date(date)),
    }
}
