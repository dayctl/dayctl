use super::*;

#[test]
fn local_events_move_between_local_calendars_but_not_to_provider_calendars() {
    let temp = TempDatabase::new();
    let database = temp.open();
    let target = database
        .with(|connection| {
            crate::calendars::repository::create_local(
                connection,
                crate::calendars::model::NewLocalCalendar {
                    name: "Side".to_owned(),
                    color: "#336699".to_owned(),
                },
            )
        })
        .unwrap();
    let account = database
        .with(|connection| {
            crate::accounts::repository::upsert_google(connection, "move", "move@example.com", None)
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
    let remote = database
        .with(crate::calendars::repository::list)
        .unwrap()
        .into_iter()
        .find(|calendar| calendar.account_id.is_some())
        .unwrap();
    let event = database
        .with(|connection| create(connection, timed("Movable")))
        .unwrap();
    let moved = |calendar: &str| EventInput {
        calendar_id: Some(calendar.to_owned()),
        ..timed("Movable")
    };

    database
        .with(|connection| update(connection, &event.id, moved(&remote.id)))
        .unwrap_err();
    let saved = database
        .with(|connection| update(connection, &event.id, moved(&target.id)))
        .unwrap();

    assert_eq!(saved.calendar_id, target.id);
    assert_eq!(saved.id, event.id);
    assert_eq!(database.with(list).unwrap().len(), 1);
    database
        .with(|connection| update(connection, &event.id, moved(&remote.id)))
        .unwrap_err();
}
