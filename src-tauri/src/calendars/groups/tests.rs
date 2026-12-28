use super::*;
use crate::calendars::model::NewLocalCalendar;
use crate::calendars::repository;

#[test]
fn groups_keep_calendars_events_and_individual_visibility() {
    let mut connection = Connection::open_in_memory().unwrap();
    crate::database::migrations::migrate(&mut connection, crate::database::migrations::MIGRATIONS)
        .unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    let connection = &mut connection;
    let calendar = repository::create_local(
        connection,
        NewLocalCalendar {
            name: "Work".into(),
            color: "#112233".into(),
        },
    )
    .unwrap();
    let first = create(connection, " Projects ").unwrap();
    let second = create(connection, "Family").unwrap();
    assert_eq!(first.name, "Projects");
    assert!(create(connection, "projects").is_err());

    assign(connection, &calendar.id, Some(&first.id)).unwrap();
    assign(connection, &calendar.id, Some(&second.id)).unwrap();
    assert!(assign(connection, &calendar.id, Some("missing")).is_err());
    update(
        connection,
        CalendarGroupUpdate {
            id: second.id.clone(),
            visible: Some(false),
            ..CalendarGroupUpdate::default()
        },
    )
    .unwrap();
    let found = |connection: &mut Connection| {
        repository::list(connection)
            .unwrap()
            .into_iter()
            .find(|item| item.id == calendar.id)
            .unwrap()
    };
    let hidden = found(connection);
    assert_eq!(hidden.group_id.as_deref(), Some(second.id.as_str()));
    assert!(hidden.visible && !hidden.group_visible);

    assert!(reorder(connection, std::slice::from_ref(&second.id)).is_err());
    reorder(connection, &[second.id.clone(), first.id.clone()]).unwrap();
    assert_eq!(list(connection).unwrap()[0].id, second.id);

    delete(connection, &second.id).unwrap();
    let kept = found(connection);
    assert_eq!(kept.group_id, None);
    assert!(kept.visible && kept.group_visible);
}

#[test]
fn placing_a_calendar_saves_its_group_and_order_together() {
    let mut connection = Connection::open_in_memory().unwrap();
    crate::database::migrations::migrate(&mut connection, crate::database::migrations::MIGRATIONS)
        .unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    let connection = &mut connection;
    let mut add = |name: &str| {
        repository::create_local(
            connection,
            NewLocalCalendar {
                name: name.into(),
                color: "#112233".into(),
            },
        )
        .unwrap()
        .id
    };
    let (alpha, beta) = (add("Alpha"), add("Beta"));
    let group = create(connection, "Work").unwrap().id;
    let names = |connection: &mut Connection| -> Vec<_> {
        repository::list(connection)
            .unwrap()
            .into_iter()
            .map(|calendar| (calendar.name, calendar.group_id.is_some()))
            .collect()
    };

    place(
        connection,
        &beta,
        Some(&group),
        &[beta.clone(), alpha.clone()],
    )
    .unwrap();
    let placed = [("Beta", true), ("Alpha", false), ("Personal", false)];
    let placed: Vec<_> = placed
        .map(|(name, grouped)| (name.to_owned(), grouped))
        .into();
    assert_eq!(names(connection), placed);

    for order in [
        vec![alpha.clone()],
        vec![beta.clone(), beta.clone()],
        vec![beta.clone(), "missing".into()],
    ] {
        assert!(place(connection, &beta, None, &order).is_err());
        assert_eq!(names(connection), placed);
    }
}
