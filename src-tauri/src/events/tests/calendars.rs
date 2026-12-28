mod moving;

use super::*;

#[test]
fn writable_google_calendar_can_become_the_default_creation_target() {
    let temp = TempDatabase::new();
    let database = temp.open();
    let account = database
        .with(|connection| {
            crate::accounts::repository::upsert_google(
                connection,
                "default-subject",
                "person@example.com",
                None,
            )
        })
        .unwrap();
    database
        .with(|connection| {
            crate::calendars::repository::sync_external(
                connection,
                &account.id,
                vec![crate::calendars::model::ExternalCalendar {
                    rename_scope: None,
                    provider_calendar_id: "work-calendar".to_owned(),
                    name: "Work".to_owned(),
                    access_level: crate::calendars::model::AccessLevel::Writer,
                    color: None,
                }],
            )
        })
        .unwrap();
    let google_calendar = database
        .with(crate::calendars::repository::list)
        .unwrap()
        .into_iter()
        .find(|calendar| calendar.account_id.is_some())
        .unwrap();
    database
        .with(|connection| {
            crate::calendars::repository::update_presentation(
                connection,
                crate::calendars::model::CalendarUpdate {
                    id: google_calendar.id.clone(),
                    name: None,
                    color: None,
                    visible: None,
                    is_default: Some(true),
                },
            )
        })
        .unwrap();
    let event = database
        .with(|connection| create(connection, timed("Uses selected default")))
        .unwrap();
    assert_eq!(event.calendar_id, google_calendar.id);
    assert_eq!(
        database
            .with(|connection| connection
                .query_row(
                    "SELECT count(*) FROM sync_outbox WHERE event_id = ?1",
                    [&event.id],
                    |row| row.get::<_, u32>(0)
                )
                .map_err(Into::into))
            .unwrap(),
        1
    );
}

#[test]
fn access_role_change_moves_unwritable_default_back_to_local_personal() {
    let database = TempDatabase::new().open();
    let account = database
        .with(|connection| {
            crate::accounts::repository::upsert_google(
                connection,
                "permission-subject",
                "person@example.com",
                None,
            )
        })
        .unwrap();
    database
        .with(|connection| {
            crate::calendars::repository::sync_external(
                connection,
                &account.id,
                vec![crate::calendars::model::ExternalCalendar {
                    rename_scope: None,
                    provider_calendar_id: "work".to_owned(),
                    name: "Work".to_owned(),
                    access_level: crate::calendars::model::AccessLevel::Writer,
                    color: None,
                }],
            )
        })
        .unwrap();
    let google = database
        .with(crate::calendars::repository::list)
        .unwrap()
        .into_iter()
        .find(|calendar| calendar.account_id.is_some())
        .unwrap();
    database
        .with(|connection| {
            crate::calendars::repository::update_presentation(
                connection,
                crate::calendars::model::CalendarUpdate {
                    id: google.id,
                    name: None,
                    color: None,
                    visible: None,
                    is_default: Some(true),
                },
            )
        })
        .unwrap();
    database
        .with(|connection| {
            crate::calendars::repository::sync_external(
                connection,
                &account.id,
                vec![crate::calendars::model::ExternalCalendar {
                    rename_scope: None,
                    provider_calendar_id: "work".to_owned(),
                    name: "Work".to_owned(),
                    access_level: crate::calendars::model::AccessLevel::Reader,
                    color: None,
                }],
            )
        })
        .unwrap();
    let calendars = database.with(crate::calendars::repository::list).unwrap();
    assert!(
        calendars
            .iter()
            .any(|calendar| { calendar.id == "local-personal" && calendar.is_default })
    );
    let created = database
        .with(|connection| create(connection, timed("Personal")))
        .unwrap();
    assert_eq!(created.calendar_id, "local-personal");
}
