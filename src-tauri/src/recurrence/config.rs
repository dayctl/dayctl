mod rules;
use rules::canonical;

mod limits;
mod pattern;
pub(super) use limits::{until_date, until_value};
pub use pattern::{Frequency, MonthlyPattern, Weekday};

use serde::{Deserialize, Serialize};

use super::time::Schedule;

const DATE: &str = "%Y-%m-%d";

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
