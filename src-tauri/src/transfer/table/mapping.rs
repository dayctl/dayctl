use super::moments::{numbers, time};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum DateOrder {
    #[default]
    DayFirst,
    MonthFirst,
}

#[derive(Clone, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields, default)]
pub struct Mapping {
    pub title: Option<usize>,
    pub start: Option<usize>,
    pub start_time: Option<usize>,
    pub end: Option<usize>,
    pub end_time: Option<usize>,
    pub all_day: Option<usize>,
    pub location: Option<usize>,
    pub description: Option<usize>,
    pub repeats: Option<usize>,
    pub time_zone: Option<usize>,
    pub uid: Option<usize>,
    pub date_order: DateOrder,
}

impl Mapping {
    pub fn suggest(rows: &[Vec<String>]) -> Self {
        let Some((headers, body)) = rows.split_first() else {
            return Self::default();
        };
        let find = |names: &[&str]| {
            names.iter().find_map(|name| {
                headers
                    .iter()
                    .position(|header| header.trim().eq_ignore_ascii_case(name))
            })
        };
        let mut mapping = Self {
            title: find(&["title", "subject", "summary", "name", "event"]),
            start: find(&["start", "start date", "starts", "date", "begin"]),
            start_time: find(&["start time"]),
            end: find(&["end", "end date", "ends", "finish"]),
            end_time: find(&["end time"]),
            all_day: find(&["all day", "all day event", "all-day"]),
            location: find(&["location", "where", "place"]),
            description: find(&["description", "notes", "details", "body"]),
            repeats: find(&["repeats", "recurrence", "rrule"]),
            time_zone: find(&["time zone", "timezone"]),
            uid: find(&["uid"]),
            date_order: DateOrder::DayFirst,
        };
        let dates = body.iter().filter_map(|row| row.get(mapping.start?));
        let mut twelve_hours = false;
        for date in dates {
            if let Some([first, second, _]) = numbers(date) {
                if first > 12 {
                    return mapping;
                }
                if second > 12 {
                    mapping.date_order = DateOrder::MonthFirst;
                    return mapping;
                }
            }
        }
        for cell in body.iter().flatten().take(200) {
            let cell = cell.trim().to_ascii_lowercase();
            twelve_hours |=
                (cell.ends_with(" am") || cell.ends_with(" pm")) && time(&cell).is_some();
        }
        if twelve_hours {
            mapping.date_order = DateOrder::MonthFirst;
        }
        mapping
    }
}
