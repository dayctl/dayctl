use super::*;

#[test]
fn an_event_changed_in_google_is_not_moved_over_waiting_edits() {
    let fixture = blocked_by_the_previous_build("two");
    recover(&fixture);

    assert!(writes(&fixture).is_empty());
    assert_eq!(fixture.placement().0, fixture.source);
    assert_eq!(fixture.placement().2, 2);
    assert_eq!(fixture.count(OPEN_CONFLICTS), 1);
}

#[test]
fn an_event_removed_from_google_stays_local_with_its_edits() {
    let fixture = blocked_by_the_previous_build("one");
    gone(&fixture, "from");
    gone(&fixture, "to");
    recover(&fixture);

    assert!(writes(&fixture).is_empty());
    assert_eq!(fixture.count(EVENTS), 1);
    assert_eq!(fixture.count(OPEN_CONFLICTS), 1);
    assert_eq!(fixture.placement().2, 2);
}

#[test]
fn a_destination_event_with_another_identity_is_not_adopted() {
    let fixture = fixture(200, LINK);
    fixture.request_move().unwrap();
    gone(&fixture, "from");
    fixture.reply(
        "GET",
        &format!("/calendars/to/events/{EVENT}"),
        200,
        &remote("another-event").to_string(),
    );
    fixture.sync();

    assert_eq!(fixture.placement().0, fixture.source);
    assert_eq!(fixture.count(FAILED), 1);
    assert_eq!(fixture.count(EVENTS), 1);
}

#[test]
fn an_unwritable_destination_fails_and_another_can_be_chosen() {
    let fixture = fixture(200, LINK);
    fixture.request_move().unwrap();
    fixture
        .execute("UPDATE calendars SET access_level = 'reader' WHERE provider_calendar_id = 'to'");
    fixture.sync();
    assert!(writes(&fixture).is_empty());
    assert_eq!(fixture.count(FAILED), 1);

    let third: String = fixture
        .database
        .with(|connection| {
            Ok(connection.query_row(
                "SELECT id FROM calendars WHERE provider_calendar_id = 'third'",
                [],
                |row| row.get(0),
            )?)
        })
        .unwrap();
    fixture.save("Planning", &third).unwrap();
    fixture.sync();
    assert_eq!(fixture.placement().0, third);
    assert!(writes(&fixture)[0].1.contains("destination=third"));
}
