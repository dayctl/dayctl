use super::*;

#[test]
fn a_table_maps_columns_and_reports_rows_it_cannot_read() {
    let (mut connection, calendar) = database();
    let table = "Subject;Start Date;Start Time;End Date;End Time;All day event;Location\r\n\
        \"Dentist; checkup\";12/20/2026;9:30 AM;12/20/2026;10:15 AM;False;\"Main\nstreet\"\r\n\
        Trip;12/24/2026;;12/26/2026;;True;\r\n\
        Lost;sometime;;;;;\r\n";
    let plan = planned(&connection, &calendar, table.as_bytes());
    assert_eq!(plan.problems.len(), 1);
    assert_eq!(plan.problems[0].label, "Row 4");
    let first = plan.ready[0].0.first(Prague);
    assert_eq!(first.title, "Dentist; checkup");
    assert_eq!(first.starts_at, "2026-12-20T08:30:00.000Z");
    assert_eq!(first.ends_at, "2026-12-20T09:15:00.000Z");
    let trip = plan.ready[1].0.first(Prague);
    assert_eq!(
        (trip.starts_at.as_str(), trip.ends_at.as_str()),
        ("2026-12-24", "2026-12-27")
    );
    assert_eq!(
        import(&mut connection, &calendar, table.as_bytes()).imported,
        2
    );
    assert_eq!(
        import(&mut connection, &calendar, table.as_bytes()).imported,
        0
    );
}

#[test]
fn spreadsheet_formulas_stay_text_and_survive_a_round_trip() {
    let cells = vec![vec![
        "=HYPERLINK(\"x\")".to_owned(),
        "-1".to_owned(),
        "a,b".to_owned(),
        "'quoted".to_owned(),
    ]];
    let text = csv::write(&cells);
    assert!(text.contains("\"'=HYPERLINK") && text.contains("\"'-1\""));
    assert_eq!(csv::parse(&text, TableLimits::default()).unwrap(), cells);
}

#[test]
fn unknown_or_oversized_files_are_refused_and_exports_never_overwrite() {
    let state = ImportState::default();
    for bytes in [
        &b"hello"[..],
        b"",
        b"\xff\xfe\x00",
        b"BEGIN:VCALENDAR\nVERSION:2.0\n",
        b"a,\"b\nc,d\n",
    ] {
        assert!(open(&state, bytes, Prague).is_err());
    }
    assert!(open(&state, &vec![b'a'; MAX_FEED_BYTES + 1], Prague).is_err());
    let rows = "a,b\n".repeat(TableLimits::default().rows + 1);
    assert!(open(&state, rows.as_bytes(), Prague).is_err());

    let directory = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    std::fs::create_dir(&directory).unwrap();
    let write = |content| {
        commands::write(&directory, "../Work: 1", Format::Ics, content)
            .unwrap()
            .file_name()
            .unwrap()
            .to_string_lossy()
            .into_owned()
    };
    assert_eq!(write(b"one"), "-Work- 1.ics");
    assert_eq!(write(b"two"), "-Work- 1 1.ics");
    std::fs::remove_dir_all(directory).unwrap();
}
