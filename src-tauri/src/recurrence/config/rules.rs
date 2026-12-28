use super::super::model::{Error, Result};
use super::super::time::Schedule;
use super::limits::until_value;
use super::limits::{MAX_COUNT, MAX_INTERVAL, check_position};
use super::pattern::{Frequency, MonthlyPattern, Weekday};
use super::{DATE, RecurrenceConfig, RecurrenceEnd};
use chrono::{Datelike, NaiveDate};

impl RecurrenceConfig {
    pub fn rule(&self, schedule: &Schedule) -> Result<String> {
        if !(1..=MAX_INTERVAL).contains(&self.interval) {
            return Err(Error::Invalid("The repeat interval must be 1 to 999."));
        }
        let start = schedule.position();
        let mut parts = vec![format!("FREQ={}", self.frequency.name())];
        if self.interval > 1 {
            parts.push(format!("INTERVAL={}", self.interval));
        }
        self.pattern(start.date(), &mut parts)?;
        self.termination(schedule, &mut parts)?;
        Ok(parts.join(";"))
    }

    pub(super) fn pattern(&self, start: NaiveDate, parts: &mut Vec<String>) -> Result<()> {
        let misplaced = Error::Invalid("This repeat setting does not apply to the frequency.");
        if self.frequency != Frequency::Weekly && !self.weekdays.is_empty() {
            return Err(misplaced);
        }
        if self.frequency != Frequency::Monthly && self.monthly.is_some() {
            return Err(misplaced);
        }
        match self.frequency {
            Frequency::Weekly => {
                let mut days = if self.weekdays.is_empty() {
                    vec![Weekday::of(start)]
                } else {
                    self.weekdays.clone()
                };
                days.sort_unstable();
                days.dedup();
                let codes: Vec<_> = days.iter().map(|day| day.code()).collect();
                parts.push(format!("BYDAY={}", codes.join(",")));
            }
            Frequency::Monthly => match self.monthly.unwrap_or(MonthlyPattern::DayOfMonth) {
                MonthlyPattern::DayOfMonth => parts.push(format!("BYMONTHDAY={}", start.day())),
                MonthlyPattern::WeekdayPosition { position } => {
                    check_position(start, position)?;
                    parts.push(format!("BYDAY={position}{}", Weekday::of(start).code()));
                }
            },
            Frequency::Daily | Frequency::Yearly => {}
        }
        Ok(())
    }

    pub(super) fn termination(&self, schedule: &Schedule, parts: &mut Vec<String>) -> Result<()> {
        match &self.end {
            RecurrenceEnd::Never => {}
            RecurrenceEnd::AfterCount { count } => {
                if !(1..=MAX_COUNT).contains(count) {
                    return Err(Error::Invalid("The number of repeats must be 1 to 999."));
                }
                parts.push(format!("COUNT={count}"));
            }
            RecurrenceEnd::OnDate { date } => {
                let last = NaiveDate::parse_from_str(date, DATE)
                    .ok()
                    .filter(|parsed| parsed.format(DATE).to_string() == *date)
                    .ok_or(Error::Invalid("Invalid end date."))?;
                if last < schedule.position().date() {
                    return Err(Error::Invalid("The end date is before the start."));
                }
                parts.push(format!("UNTIL={}", until_value(schedule, last)));
            }
        }
        Ok(())
    }
}

pub(super) fn canonical(rule: &str, schedule: &Schedule) -> String {
    const ORDER: [&str; 6] = [
        "FREQ=",
        "INTERVAL=",
        "BYDAY=",
        "BYMONTHDAY=",
        "COUNT=",
        "UNTIL=",
    ];

    let every_week = !rule.contains("INTERVAL=") || rule.contains("INTERVAL=1;");
    let mut parts: Vec<String> = rule
        .split(';')
        .filter(|part| *part != "INTERVAL=1" && !(every_week && part.starts_with("WKST=")))
        .map(str::to_owned)
        .collect();
    let has = |parts: &[String], name: &str| parts.iter().any(|part| part.starts_with(name));
    let start = schedule.position().date();
    if has(&parts, "FREQ=WEEKLY") && !has(&parts, "BYDAY=") {
        parts.push(format!("BYDAY={}", Weekday::of(start).code()));
    }
    if has(&parts, "FREQ=MONTHLY") && !has(&parts, "BYDAY=") && !has(&parts, "BYMONTHDAY=") {
        parts.push(format!("BYMONTHDAY={}", start.day()));
    }
    for part in &mut parts {
        if let Some(days) = part.strip_prefix("BYDAY=")
            && let Some(mut days) = days
                .split(',')
                .map(Weekday::from_code)
                .collect::<Option<Vec<_>>>()
        {
            days.sort_unstable();
            let codes: Vec<_> = days.iter().map(|day| day.code()).collect();
            *part = format!("BYDAY={}", codes.join(","));
        }
    }
    parts.sort_by_key(|part| {
        ORDER
            .iter()
            .position(|name| part.starts_with(name))
            .unwrap_or(ORDER.len())
    });
    parts.join(";")
}
