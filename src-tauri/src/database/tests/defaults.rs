use super::{defaults, schema, seed_v4};
use crate::calendars::{
    model::{AccessLevel, CalendarSource, ExternalCalendar},
    repository as calendars,
};
use crate::events::{model::EventInput, repository as events};
use uuid::Uuid;

#[test]
fn version_four_preserves_existing_google_default() {
    let fixture = schema(4);
    let mut connection = fixture.raw();
    let (_, _, calendar_id, _) = seed_v4(&mut connection);
    connection
        .execute("UPDATE calendars SET is_default = 0", [])
        .unwrap();
    connection
        .execute(
            "UPDATE calendars SET is_default = 1 WHERE id = ?1",
            [&calendar_id],
        )
        .unwrap();
    drop(connection);
    let database = fixture.open();
    let listed = database.with(calendars::list).unwrap();
    assert_eq!(defaults(&database), vec![calendar_id]);
    assert!(
        listed
            .iter()
            .any(|calendar| calendar.id == "local-personal")
    );
}

#[test]
fn version_four_preserves_existing_local_default() {
    let fixture = schema(4);
    let database = fixture.open();
    let listed = database.with(calendars::list).unwrap();
    assert_eq!(defaults(&database), vec!["local-personal"]);
    assert!(
        listed
            .iter()
            .any(|calendar| calendar.id == "local-personal" && calendar.is_default)
    );
}

#[test]
fn creating_a_calendar_restores_missing_default_to_personal() {
    let fixture = schema(4);
    let database = fixture.open();
    database
        .with(|connection| {
            connection.execute("UPDATE calendars SET is_default = 0", [])?;
            calendars::create_local(
                connection,
                crate::calendars::model::NewLocalCalendar {
                    name: "Another calendar".to_owned(),
                    color: "#456789".to_owned(),
                },
            )?;
            Ok(())
        })
        .unwrap();
    assert_eq!(defaults(&database), vec!["local-personal"]);
}

#[test]
fn migration_repairs_missing_read_only_and_multiple_default_selections() {
    for invalid_case in ["missing", "readonly", "multiple"] {
        let fixture = schema(4);
        let mut connection = fixture.raw();
        let (_, _, calendar_id, _) = seed_v4(&mut connection);
        match invalid_case {
            "missing" => {
                connection
                    .execute("UPDATE calendars SET is_default = 0", [])
                    .unwrap();
            }
            "readonly" => {
                connection
                    .execute("UPDATE calendars SET is_default = 0", [])
                    .unwrap();
                connection.execute("UPDATE calendars SET access_level = 'reader', is_default = 1 WHERE id = ?1", [&calendar_id]).unwrap();
            }
            "multiple" => {
                connection
                    .execute("DROP INDEX one_default_calendar", [])
                    .unwrap();
                connection
                    .execute("UPDATE calendars SET is_default = 1", [])
                    .unwrap();
            }
            _ => unreachable!(),
        }
        drop(connection);
        let database = fixture.open();
        assert_eq!(
            defaults(&database),
            if invalid_case == "multiple" {
                vec![calendar_id]
            } else {
                vec!["local-personal".to_owned()]
            }
        );
        database.with(calendars::list).unwrap();
        database.with(crate::events::repository::list).unwrap();
    }
}

#[test]
fn disconnecting_default_google_account_falls_back_to_personal() {
    let fixture = schema(4);
    let mut connection = fixture.raw();
    let account_id = Uuid::new_v4().to_string();
    connection
        .execute(
            "INSERT INTO accounts (id, provider, provider_subject, email, status, created_at, updated_at)
             VALUES (?1, 'google', 'disconnect-subject', 'disconnect@example.com', 'connected', 'created', 'updated')",
            [&account_id],
        )
        .unwrap();
    calendars::sync_external(
        &mut connection,
        &account_id,
        vec![ExternalCalendar {
            provider_calendar_id: "selected-calendar".to_owned(),
            name: "Selected".to_owned(),
            access_level: AccessLevel::Writer,
            color: None,
        }],
    )
    .unwrap();
    let selected = calendars::list(&mut connection)
        .unwrap()
        .into_iter()
        .find(|calendar| calendar.source == CalendarSource::Google)
        .unwrap();
    calendars::update_presentation(
        &mut connection,
        crate::calendars::model::CalendarUpdate {
            id: selected.id,
            name: None,
            color: None,
            visible: None,
            is_default: Some(true),
        },
    )
    .unwrap();
    drop(connection);

    let database = fixture.open();
    assert_ne!(defaults(&database), vec!["local-personal"]);
    database
        .with(|connection| crate::accounts::repository::disconnect(connection, &account_id))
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
