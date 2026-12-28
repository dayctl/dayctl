mod deletion;

use super::{defaults, schema, seed_v4};
use crate::calendars::repository as calendars;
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
