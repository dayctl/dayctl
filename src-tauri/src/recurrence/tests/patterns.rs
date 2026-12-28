use super::*;

#[test]
fn daily_weekly_monthly_and_yearly_rules() {
    let start = || timed("2025-01-31 09:00", "UTC");
    assert_eq!(
        days(start(), "FREQ=DAILY;INTERVAL=3", "2025-02-01", "2025-02-10"),
        ["2025-02-03", "2025-02-06", "2025-02-09"]
    );
    assert_eq!(
        days(
            start(),
            "FREQ=WEEKLY;BYDAY=MO,WE,FR",
            "2025-02-01",
            "2025-02-08"
        ),
        ["2025-02-03", "2025-02-05", "2025-02-07"]
    );
    assert_eq!(
        days(start(), "FREQ=MONTHLY", "2025-01-01", "2025-08-01"),
        ["2025-01-31", "2025-03-31", "2025-05-31", "2025-07-31"]
    );
    assert_eq!(
        days(
            timed("2025-02-03 09:00", "UTC"),
            "FREQ=MONTHLY;BYDAY=1MO",
            "2025-02-01",
            "2025-04-01"
        ),
        ["2025-02-03", "2025-03-03"]
    );
    assert_eq!(
        days(
            start(),
            "FREQ=MONTHLY;BYDAY=-1FR",
            "2025-02-01",
            "2025-04-01"
        ),
        ["2025-02-28", "2025-03-28"]
    );
    assert_eq!(
        days(
            all_day("2024-02-29", 1),
            "FREQ=YEARLY",
            "2027-01-01",
            "2028-12-01"
        ),
        ["2028-02-29"]
    );
}

#[test]
fn rfc_5545_examples() {
    for (start, text, expected) in [
        (
            "1997-05-12",
            "FREQ=YEARLY;BYWEEKNO=20;BYDAY=MO;COUNT=3",
            &["1997-05-12", "1998-05-11", "1999-05-17"][..],
        ),
        (
            "1997-05-19",
            "FREQ=YEARLY;BYDAY=20MO;COUNT=3",
            &["1997-05-19", "1998-05-18", "1999-05-17"],
        ),
        (
            "1997-09-04",
            "FREQ=MONTHLY;COUNT=3;BYDAY=TU,WE,TH;BYSETPOS=3",
            &["1997-09-04", "1997-10-07", "1997-11-06"],
        ),
        (
            "1997-09-29",
            "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-2;COUNT=3",
            &["1997-09-29", "1997-10-30", "1997-11-27"],
        ),
        (
            "1997-08-05",
            "FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=MO",
            &["1997-08-05", "1997-08-10", "1997-08-19", "1997-08-24"],
        ),
        (
            "1997-08-05",
            "FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=SU",
            &["1997-08-05", "1997-08-17", "1997-08-19", "1997-08-31"],
        ),
        (
            "2007-01-15",
            "FREQ=MONTHLY;BYMONTHDAY=15,30;COUNT=5",
            &[
                "2007-01-15",
                "2007-01-30",
                "2007-02-15",
                "2007-03-15",
                "2007-03-30",
            ],
        ),
        (
            "1996-11-05",
            "FREQ=YEARLY;INTERVAL=4;BYMONTH=11;BYDAY=TU;BYMONTHDAY=2,3,4,5,6,7,8;COUNT=3",
            &["1996-11-05", "2000-11-07", "2004-11-02"],
        ),
    ] {
        let schedule = all_day(start, 1);
        let year: i32 = start[..4].parse().unwrap();
        let mut found = Vec::new();
        for offset in 0..10 {
            found.extend(days(
                schedule,
                text,
                &format!("{}-01-01", year + offset),
                &format!("{}-01-01", year + offset + 1),
            ));
        }
        found.dedup();
        assert_eq!(found, expected, "{text}");
    }
}

#[test]
fn sparse_rules_match_an_independent_calendar_walk_up_to_the_budget() {
    use chrono::{Datelike, Weekday};

    let start = date("1904-02-29");
    let schedule = all_day("1904-02-29", 1);
    let text = "FREQ=DAILY;BYMONTH=2;BYMONTHDAY=29;BYDAY=MO";
    let expected: Vec<_> = start
        .iter_days()
        .take(99_000)
        .filter(|day| day.month() == 2 && day.day() == 29 && day.weekday() == Weekday::Mon)
        .collect();
    assert!(expected.len() > 5);
    for day in expected {
        let found = days(
            schedule,
            text,
            &format!("{}-01-01", day.year()),
            &format!("{}-01-01", day.year() + 1),
        );
        assert_eq!(found, [day.to_string()]);
    }
    assert!(days(schedule, text, "2150-01-01", "2151-01-01").is_empty());
}

#[test]
fn sparse_yearly_rules_reach_distant_windows() {
    assert_eq!(
        days(
            all_day("2020-12-31", 1),
            "FREQ=YEARLY;BYYEARDAY=366",
            "2196-01-01",
            "2197-01-01"
        ),
        ["2196-12-31"]
    );
    assert_eq!(
        days(
            all_day("2020-12-28", 1),
            "FREQ=YEARLY;BYWEEKNO=53;BYDAY=MO",
            "2048-01-01",
            "2049-01-01"
        ),
        ["2048-12-28"]
    );
    assert!(
        days(
            all_day("1900-01-01", 1),
            "FREQ=YEARLY;INTERVAL=1000",
            "2150-01-01",
            "2151-01-01"
        )
        .is_empty()
    );
}
