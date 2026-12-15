use chrono::{Datelike, NaiveDate, NaiveDateTime, NaiveTime, Weekday as ChronoWeekday};
use serde::{Deserialize, Serialize};

use super::model::{Error, Result};
use super::time::{Schedule, Zone};

const MAX_INTERVAL: u32 = 999;
const MAX_COUNT: u32 = 999;
const DATE: &str = "%Y-%m-%d";

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Frequency {
    Daily,
    Weekly,
    Monthly,
    Yearly,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, Ord, PartialEq, PartialOrd, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Weekday {
    Monday,
    Tuesday,
    Wednesday,
    Thursday,
    Friday,
    Saturday,
    Sunday,
}

impl Weekday {
    fn code(self) -> &'static str {
        match self {
            Self::Monday => "MO",
            Self::Tuesday => "TU",
            Self::Wednesday => "WE",
            Self::Thursday => "TH",
            Self::Friday => "FR",
            Self::Saturday => "SA",
            Self::Sunday => "SU",
        }
    }

    fn from_code(code: &str) -> Option<Self> {
        [
            Self::Monday,
            Self::Tuesday,
            Self::Wednesday,
            Self::Thursday,
            Self::Friday,
            Self::Saturday,
            Self::Sunday,
        ]
        .into_iter()
        .find(|day| day.code() == code)
    }

    fn of(date: NaiveDate) -> Self {
        match date.weekday() {
            ChronoWeekday::Mon => Self::Monday,
            ChronoWeekday::Tue => Self::Tuesday,
            ChronoWeekday::Wed => Self::Wednesday,
            ChronoWeekday::Thu => Self::Thursday,
            ChronoWeekday::Fri => Self::Friday,
            ChronoWeekday::Sat => Self::Saturday,
            ChronoWeekday::Sun => Self::Sunday,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum MonthlyPattern {
    DayOfMonth,
    WeekdayPosition { position: i8 },
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum RecurrenceEnd {
    Never,
    OnDate { date: String },
    AfterCount { count: u32 },
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RecurrenceConfig {
    pub frequency: Frequency,
    pub interval: u32,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub weekdays: Vec<Weekday>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub monthly: Option<MonthlyPattern>,
    pub end: RecurrenceEnd,
}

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

    fn pattern(&self, start: NaiveDate, parts: &mut Vec<String>) -> Result<()> {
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

    fn termination(&self, schedule: &Schedule, parts: &mut Vec<String>) -> Result<()> {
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

    pub fn from_provider_rule(rule: &str, schedule: &Schedule) -> Option<Self> {
        Self::from_rule(&canonical(rule, schedule), schedule)
    }

    pub fn from_rule(rule: &str, schedule: &Schedule) -> Option<Self> {
        let mut interval = 1;
        let (mut frequency, mut by_day, mut by_month_day, mut end) = (None, None, None, None);
        for part in rule.split(';') {
            let (name, value) = part.split_once('=')?;
            match name {
                "FREQ" => frequency = Some(Frequency::from_name(value)?),
                "INTERVAL" => interval = value.parse().ok()?,
                "BYDAY" => by_day = Some(value),
                "BYMONTHDAY" => by_month_day = Some(value),
                "COUNT" => {
                    end = Some(RecurrenceEnd::AfterCount {
                        count: value.parse().ok()?,
                    });
                }
                "UNTIL" => {
                    end = Some(RecurrenceEnd::OnDate {
                        date: until_date(schedule, value)?,
                    });
                }
                _ => return None,
            }
        }
        let frequency = frequency?;
        let (weekdays, monthly) = match frequency {
            Frequency::Weekly => (
                by_day?
                    .split(',')
                    .map(Weekday::from_code)
                    .collect::<Option<Vec<_>>>()?,
                None,
            ),
            Frequency::Monthly if by_month_day.is_some() => {
                (Vec::new(), Some(MonthlyPattern::DayOfMonth))
            }
            Frequency::Monthly => {
                let token = by_day?;
                let position = token.get(..token.len().checked_sub(2)?)?.parse().ok()?;
                (
                    Vec::new(),
                    Some(MonthlyPattern::WeekdayPosition { position }),
                )
            }
            Frequency::Daily | Frequency::Yearly => (Vec::new(), None),
        };
        let config = Self {
            frequency,
            interval,
            weekdays,
            monthly,
            end: end.unwrap_or(RecurrenceEnd::Never),
        };
        (config.rule(schedule).ok()? == rule).then_some(config)
    }
}

fn canonical(rule: &str, schedule: &Schedule) -> String {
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

impl Frequency {
    fn name(self) -> &'static str {
        match self {
            Self::Daily => "DAILY",
            Self::Weekly => "WEEKLY",
            Self::Monthly => "MONTHLY",
            Self::Yearly => "YEARLY",
        }
    }

    fn from_name(name: &str) -> Option<Self> {
        [Self::Daily, Self::Weekly, Self::Monthly, Self::Yearly]
            .into_iter()
            .find(|frequency| frequency.name() == name)
    }
}

fn check_position(start: NaiveDate, position: i8) -> Result<()> {
    let from_start = i8::try_from((start.day() - 1) / 7 + 1).unwrap_or(0);
    let is_last = (start + chrono::TimeDelta::days(7)).month() != start.month();
    let valid = match position {
        -1 => is_last,
        1..=4 => position == from_start,
        _ => false,
    };
    if valid {
        Ok(())
    } else {
        Err(Error::Invalid(
            "The weekday position does not match the start date.",
        ))
    }
}

pub(super) fn until_value(schedule: &Schedule, last: NaiveDate) -> String {
    let end_of_day = last.and_time(NaiveTime::from_hms_opt(23, 59, 59).unwrap_or_default());
    match schedule {
        Schedule::AllDay { .. } => last.format("%Y%m%d").to_string(),
        Schedule::Timed {
            zone: Zone::Floating,
            ..
        } => end_of_day.format("%Y%m%dT%H%M%S").to_string(),
        Schedule::Timed { zone, .. } => zone
            .instant(end_of_day, chrono_tz::UTC)
            .format("%Y%m%dT%H%M%SZ")
            .to_string(),
    }
}

pub(super) fn until_date(schedule: &Schedule, value: &str) -> Option<String> {
    let local: NaiveDateTime = match schedule {
        Schedule::AllDay { .. } => NaiveDate::parse_from_str(value, "%Y%m%d")
            .ok()?
            .and_time(NaiveTime::MIN),
        Schedule::Timed {
            zone: Zone::Floating,
            ..
        } => NaiveDateTime::parse_from_str(value, "%Y%m%dT%H%M%S").ok()?,
        Schedule::Timed { zone, .. } => {
            let instant = NaiveDateTime::parse_from_str(value.strip_suffix('Z')?, "%Y%m%dT%H%M%S")
                .ok()?
                .and_utc();
            zone.local(instant, chrono_tz::UTC)
        }
    };
    Some(local.date().format(DATE).to_string())
}
