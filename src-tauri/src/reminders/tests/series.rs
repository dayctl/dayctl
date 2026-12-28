use super::*;

#[test]
fn keeps_wall_clock_time_across_a_time_change() {
    let fixture = Fixture::new(Prague);
    fixture.series(
        "2027-03-27T08:00:00.000Z",
        "2027-03-27T09:00:00.000Z",
        "daily",
        &[30],
    );
    fixture.create("2027-03-28", "2027-03-29", &[-540, 900]);

    fixture.run("2027-03-27T00:00:00Z");

    let mut times: Vec<_> = fixture
        .presented()
        .into_iter()
        .filter_map(|alert| alert.at)
        .filter(|time| *time < at("2027-03-29T00:00:00Z"))
        .collect();
    times.sort();
    assert_eq!(
        times,
        [
            at("2027-03-27T07:30:00Z"),
            at("2027-03-27T08:00:00Z"),
            at("2027-03-28T06:30:00Z"),
            at("2027-03-28T07:00:00Z"),
        ]
    );
}

#[test]
fn occurrences_keep_their_own_reminders_through_series_edits() {
    let fixture = Fixture::new(UTC);
    let series = fixture.series(START, END, "daily", &[10]);
    let second = ("2026-12-29T09:00:00.000Z", "2026-12-29T10:00:00.000Z");
    fixture
        .edit_series(
            (&series, "20261229T090000"),
            "occurrence",
            second,
            Some(vec![45]),
            true,
        )
        .unwrap();
    let reminders = || -> Vec<_> {
        fixture
            .found("2026-12-28T00:00:00Z")
            .into_iter()
            .take(3)
            .map(|(start, minutes, _)| (start[8..16].to_owned(), minutes))
            .collect()
    };
    let expected = |time: &str, minutes: [i32; 3]| -> Vec<_> {
        (28..)
            .zip(minutes)
            .map(|(day, minutes)| (format!("{day}T{time}"), vec![minutes]))
            .collect()
    };
    assert_eq!(reminders(), expected("09:00", [10, 45, 10]));

    fixture
        .edit_series(
            (&series, "20261228T090000"),
            "series",
            ("2026-12-28T11:00:00.000Z", "2026-12-28T12:00:00.000Z"),
            None,
            false,
        )
        .unwrap();
    assert_eq!(reminders(), expected("11:00", [10, 45, 10]));

    let split = fixture
        .edit_series(
            (&series, "20261229T110000"),
            "following",
            ("2026-12-29T12:00:00.000Z", "2026-12-29T13:00:00.000Z"),
            None,
            false,
        )
        .unwrap();
    let created = split["createdSeriesId"].as_str().unwrap();
    let mut moved = expected("12:00", [10, 45, 10]);
    moved[0].0 = "28T11:00".to_owned();
    assert_eq!(reminders(), moved);

    fixture
        .edit_series(
            (created, "20261229T120000"),
            "series",
            ("2026-12-29T12:00:00.000Z", "2026-12-29T13:00:00.000Z"),
            Some(vec![5]),
            true,
        )
        .unwrap();
    moved[1].1 = vec![5];
    moved[2].1 = vec![5];
    assert_eq!(reminders(), moved);
}

#[test]
fn cancelled_occurrences_do_not_alert() {
    let fixture = Fixture::new(UTC);
    let series = fixture.series(START, END, "daily", &[10]);
    fixture.run("2026-12-28T00:00:00Z");
    fixture.presented();
    let request = json!({
        "seriesId": series, "originalStart": "20261229T090000",
        "expectedRevision": "1", "scope": "occurrence",
    });
    fixture
        .database
        .with(|connection| {
            let revision: i64 =
                connection.query_row("SELECT revision FROM event_series", [], |row| row.get(0))?;
            let mut request = request.clone();
            request["expectedRevision"] = json!(revision.to_string());
            crate::events::series_edit_request::delete(
                connection,
                &serde_json::from_value(request).unwrap(),
            )
        })
        .unwrap();

    fixture.run("2026-12-28T00:01:00Z");

    assert_eq!(fixture.withdrawn(), 1);
    assert_eq!(fixture.presented(), []);
}
