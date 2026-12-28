use super::*;

pub(super) fn plain_events(session: &Session) {
    session.sync("initial");
    assert!(session.titles().is_empty());

    session
        .database
        .with(|connection| {
            crate::events::repository::create(connection, input(&session.calendar_id, "Created", 9))
        })
        .unwrap();
    session.sync("create");
    session.sync("after create");
    session.settled("create");
    assert_eq!(session.titles(), ["Created"]);

    let id = session.ids().remove(0);
    session
        .database
        .with(|connection| {
            crate::events::repository::update(
                connection,
                &id,
                input(&session.calendar_id, "Edited", 11),
            )
        })
        .unwrap();
    session.sync("update");
    session.settled("update");

    session.live.put(
        "external.ics",
        "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//EN\r\nBEGIN:VEVENT\r\nUID:external\r\n\
         DTSTAMP:20261201T000000Z\r\nDTSTART:20261217T150000Z\r\nDTEND:20261217T160000Z\r\n\
         SUMMARY:External\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n",
    );
    session.sync("incremental add");
    assert_eq!(session.titles(), ["Edited", "External"]);
    session.live.remove("external.ics");
    session.sync("incremental delete");
    assert_eq!(session.titles(), ["Edited"]);

    let id = session.ids().remove(0);
    session
        .database
        .with(|connection| crate::events::repository::delete(connection, &id))
        .unwrap();
    session.sync("delete");
    session.settled("delete");
    assert!(session.titles().is_empty());
}

pub(super) fn conflict(session: &Session) {
    session
        .database
        .with(|connection| {
            crate::events::repository::create(
                connection,
                input(&session.calendar_id, "Shared state", 9),
            )
        })
        .unwrap();
    session.sync("seed conflict");
    session.sync("after seed");
    let name = session.rows("SELECT provider_event_id FROM external_event_links l JOIN events e ON e.id = l.event_id WHERE e.deleted_at IS NULL").remove(0);
    session.live.remove(&name);
    session.live.put(
        &name,
        &format!(
            "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//EN\r\nBEGIN:VEVENT\r\nUID:{}\r\n\
             DTSTAMP:20261201T000000Z\r\nDTSTART:20261217T090000Z\r\nDTEND:20261217T100000Z\r\n\
             SUMMARY:Remote\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n",
            name.trim_end_matches("_dayctl.ics")
        ),
    );
    let id = session.ids().remove(0);
    session
        .database
        .with(|connection| {
            crate::events::repository::update(
                connection,
                &id,
                input(&session.calendar_id, "Local", 9),
            )
        })
        .unwrap();
    let _ = session
        .engine
        .sync_account_with_credential(&session.account_id, "pass");
    let conflict = session.engine.list_conflicts(None).unwrap().remove(0);
    session
        .engine
        .resolve_with_credential(
            &conflict.summary.id,
            &conflict.summary.revision,
            ConflictResolution::KeepLocal,
            "pass",
        )
        .unwrap();
    session.sync("resolved");
    session.sync("after resolved");
    session.settled("resolved");
    assert_eq!(session.titles(), ["Local"]);
}
