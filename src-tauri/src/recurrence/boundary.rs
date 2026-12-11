use std::collections::BTreeSet;

use chrono::{NaiveDate, NaiveDateTime};

use super::config::{until_date, until_value};
use super::expand::{check_input, members, rule_positions};
use super::model::{Error, Limits, Recurrence, Result};
use super::rule;
use super::time::Schedule;

pub fn positions(
    schedule: &Schedule,
    recurrence: &Recurrence,
    horizon: NaiveDateTime,
) -> Result<BTreeSet<NaiveDateTime>> {
    let limits = Limits::default();
    check_input(schedule, recurrence, &limits)?;
    members(schedule, recurrence, horizon, &limits, |_| true)
}

pub fn rule_instances_before(
    schedule: &Schedule,
    rule_text: &str,
    boundary: NaiveDateTime,
) -> Result<u32> {
    let mut found = BTreeSet::new();
    rule_positions(
        rule_text,
        schedule,
        boundary,
        &Limits::default(),
        |position| position < boundary,
        &mut found,
    )?;
    Ok(u32::try_from(found.len()).unwrap_or(u32::MAX))
}

pub fn rule_count(rule_text: &str) -> Option<u32> {
    rule_text
        .split(';')
        .find_map(|part| part.strip_prefix("COUNT="))
        .and_then(|count| count.parse().ok())
}

pub fn without_termination(rule_text: &str) -> String {
    rule_text
        .split(';')
        .filter(|part| !part.starts_with("COUNT=") && !part.starts_with("UNTIL="))
        .collect::<Vec<_>>()
        .join(";")
}

pub fn with_count(rule_text: &str, count: u32) -> Result<String> {
    rule::canonical(&format!("{};COUNT={count}", without_termination(rule_text)))
}

const PARTS_THAT_SURVIVE_A_NEW_START: [&str; 8] = [
    "FREQ",
    "INTERVAL",
    "COUNT",
    "UNTIL",
    "WKST",
    "BYDAY",
    "BYMONTHDAY",
    "BYMONTH",
];

pub fn survives_a_new_start(rule_text: &str) -> bool {
    rule_text.split(';').all(|part| {
        part.split_once('=')
            .is_some_and(|(name, _)| PARTS_THAT_SURVIVE_A_NEW_START.contains(&name))
    })
}

pub fn retarget_until(rule_text: &str, from: &Schedule, to: &Schedule) -> Result<String> {
    let Some(value) = rule_text
        .split(';')
        .find_map(|part| part.strip_prefix("UNTIL="))
    else {
        return Ok(rule_text.to_owned());
    };
    let last = until_date(from, value)
        .and_then(|date| NaiveDate::parse_from_str(&date, "%Y-%m-%d").ok())
        .ok_or(Error::Invalid("The repeat end is not valid."))?;
    rule::canonical(&format!(
        "{};UNTIL={}",
        without_termination(rule_text),
        until_value(to, last)
    ))
}
