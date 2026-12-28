use super::*;

#[test]
fn disconnecting_default_google_account_falls_back_to_personal() {
    let fixture = schema(4);
    let connection = fixture.raw();
    let account_id = Uuid::new_v4().to_string();
    connection
        .execute(
            "INSERT INTO accounts (id, provider, provider_subject, email, status, created_at, updated_at)
             VALUES (?1, 'google', 'disconnect-subject', 'disconnect@example.com', 'connected', 'created', 'updated')",
            [&account_id],
        )
        .unwrap();
    let selected = super::super::insert_google_calendar(
        &connection,
        &account_id,
        "selected-calendar",
        "Selected",
    );
    connection
        .execute("UPDATE calendars SET is_default = 0", [])
        .unwrap();
    connection
        .execute(
            "UPDATE calendars SET is_default = 1 WHERE id = ?1",
            [&selected],
        )
        .unwrap();
    drop(connection);

    let database = fixture.open();
    assert_ne!(defaults(&database), vec!["local-personal"]);
    database
        .with(|connection| crate::accounts::repository::disconnect(connection, &account_id, None))
        .unwrap();
    assert_eq!(defaults(&database), vec!["local-personal"]);
    assert_eq!(database.with(calendars::list).unwrap().len(), 1);
}

#[test]
fn deleting_local_calendar_removes_its_events_and_repairs_default() {
    let fixture = schema(4);
    let database = fixture.open();
    let deleted_id = database
        .with(|connection| {
            let calendar = calendars::create_local(
                connection,
                crate::calendars::model::NewLocalCalendar {
                    name: "Work".to_owned(),
                    color: "#456789".to_owned(),
                },
            )?;
            events::create(
                connection,
                EventInput {
                    calendar_id: Some(calendar.id.clone()),
                    title: "Local event".to_owned(),
                    starts_at: "2026-12-07T09:00:00.000Z".to_owned(),
                    ends_at: "2026-12-07T10:00:00.000Z".to_owned(),
                    ..EventInput::default()
                },
            )?;
            calendars::update_local(
                connection,
                crate::calendars::model::CalendarUpdate {
                    id: calendar.id.clone(),
                    name: None,
                    color: None,
                    visible: None,
                    is_default: Some(true),
                },
            )?;
            Ok(calendar.id)
        })
        .unwrap();

    database
        .with(|connection| calendars::delete_local(connection, &deleted_id))
        .unwrap();
    assert_eq!(defaults(&database), vec!["local-personal"]);
    assert!(
        database
            .with(calendars::list)
            .unwrap()
            .iter()
            .all(|calendar| calendar.id != deleted_id)
    );
    assert!(database.with(events::list).unwrap().is_empty());
}

#[test]
fn deleting_last_local_calendar_is_rejected_without_changing_data() {
    let fixture = schema(4);
    let database = fixture.open();
    let result = database.with(|connection| calendars::delete_local(connection, "local-personal"));
    assert!(result.is_err());
    assert!(
        database
            .with(calendars::list)
            .unwrap()
            .iter()
            .any(|calendar| calendar.id == "local-personal")
    );
}
