use super::*;

#[test]
#[ignore = "measurement: cargo test --release range_ipc_benchmark -- --ignored --nocapture"]
fn range_ipc_benchmark() {
    let mut connection = database();
    for index in 0..10_000 {
        let month = 1 + index % 12;
        let day = 1 + index % 28;
        add(
            &mut connection,
            false,
            &format!("2026-{month:02}-{day:02}T10:00:00.000Z"),
            &format!("2026-{month:02}-{day:02}T11:00:00.000Z"),
        );
    }
    let rules = [
        ("2015-01-05", "FREQ=DAILY"),
        ("2015-01-05", "FREQ=WEEKLY;BYDAY=MO,WE,FR"),
        ("2015-01-30", "FREQ=MONTHLY;BYDAY=-1FR"),
        ("2015-01-05", "FREQ=YEARLY"),
    ];
    for index in 0..200 {
        let (day, rule) = rules[index % rules.len()];
        let start = chrono::NaiveDate::parse_from_str(day, "%Y-%m-%d")
            .unwrap()
            .and_hms_opt(9, 0, 0)
            .unwrap();
        series::create(
            &mut connection,
            LOCAL,
            SeriesInput {
                details: Details {
                    title: "Series".to_owned(),
                    location: None,
                    description: None,
                },
                schedule: Schedule::Timed {
                    start,
                    zone: Zone::named("Europe/Prague").unwrap(),
                    seconds: 3_600,
                },
                recurrence: Recurrence {
                    rule: Some(rule.to_owned()),
                    ..Default::default()
                },
            },
        )
        .unwrap();
    }

    let started = std::time::Instant::now();
    let everything = events::list(&mut connection).unwrap();
    let bytes = serde_json::to_vec(&everything).unwrap().len();
    println!(
        "list_events (ordinary events only): {} events, {} KiB, {:?}",
        everything.len(),
        bytes / 1024,
        started.elapsed()
    );

    let limits = Limits::default();
    for (label, start, end) in [
        ("one month", "2026-06-01", "2026-07-01"),
        ("six weeks", "2026-05-25", "2026-07-06"),
        ("one month in 2180", "2180-06-01", "2180-07-01"),
    ] {
        let window = request(start, end, "Europe/Prague")
            .window(&limits)
            .unwrap();
        let started = std::time::Instant::now();
        let snapshot = range::snapshot(&connection, &window).unwrap();
        let read = started.elapsed();
        let result = range::resolve(snapshot, &window, &limits).unwrap();
        let bytes = serde_json::to_vec(&result).unwrap().len();
        println!(
            "range {label}: {} items, {} failed, {} KiB, read {read:?}, total {:?}",
            result.items.len(),
            result.failed.len(),
            bytes / 1024,
            started.elapsed()
        );
    }
}
