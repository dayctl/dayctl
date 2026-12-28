use super::*;

pub(super) fn foreign_properties(session: &Session) {
    session.live.put(
        "rich.ics",
        "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//EN\r\nBEGIN:VEVENT\r\nUID:rich\r\n\
         DTSTAMP:20261201T000000Z\r\nDTSTART:20261218T150000Z\r\nDTEND:20261218T160000Z\r\n\
         RRULE:FREQ=DAILY;COUNT=2\r\nSUMMARY:Rich\r\nX-KEEP:yes\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\n\
         DESCRIPTION:Alarm\r\nTRIGGER:-PT15M\r\nEND:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n",
    );
    session.sync("rich series");
    let rich = session
        .rows(
            "SELECT id FROM events WHERE title = 'Rich' AND deleted_at IS NULL ORDER BY starts_at",
        )
        .remove(0);
    session
        .database
        .with(|connection| {
            let mut changed = input(&session.calendar_id, "Rich once", 15);
            changed.starts_at = "2026-12-18T15:00:00.000Z".to_owned();
            changed.ends_at = "2026-12-18T16:00:00.000Z".to_owned();
            crate::events::repository::update(connection, &rich, changed)
        })
        .unwrap();
    session.sync("edit rich occurrence");
    let stored = session.live.get("rich.ics");
    for kept in [
        "X-KEEP:yes",
        "TRIGGER:-PT15M",
        "SUMMARY:Rich once",
        "RECURRENCE-ID:20261218T150000Z",
    ] {
        assert!(stored.contains(kept), "{kept}");
    }
}

pub(super) fn discovery(session: &Session) {
    session.live.create_calendar("later");
    let report = session
        .engine
        .sync_account_with_credential(&session.account_id, "pass")
        .unwrap();
    assert!(report.changed, "rediscovery");
    let access = |name: &str| {
        session
            .rows(&format!(
                "SELECT access_level FROM calendars WHERE name = '{name}'"
            ))
            .remove(0)
    };
    assert_eq!(access("later"), "writer");
    assert_eq!(access("Locked"), "reader");
    let locked = session
        .rows("SELECT id FROM calendars WHERE name = 'Locked'")
        .remove(0);
    assert!(
        session
            .database
            .with(|connection| {
                crate::events::repository::create(connection, input(&locked, "Refused", 9))
            })
            .is_err()
    );
}

pub(super) fn outage(session: &Session) {
    session.live.signal("-STOP");
    session
        .database
        .with(|connection| {
            crate::events::repository::create(
                connection,
                input(&session.calendar_id, "Offline", 20),
            )
        })
        .unwrap();
    let report = session
        .engine
        .sync_account_with_credential(&session.account_id, "pass");
    session.live.signal("-CONT");
    assert!(report.is_ok_and(|report| report.outcome != SyncOutcome::Successful));
    assert!(!session.rows("SELECT status FROM sync_outbox").is_empty());
    session.engine.retry_failed(&session.account_id).unwrap();
    session.database
        .with(|connection| {
            connection.execute_batch(
                "UPDATE sync_outbox SET retry_after = NULL; UPDATE calendar_sync_state SET retry_after = NULL;",
            )?;
            Ok(())
        })
        .unwrap();
    session.sync("after outage");
    session.sync("after outage again");
    session.settled("outage");
    assert_eq!(
        session
            .titles()
            .iter()
            .filter(|title| *title == "Offline")
            .count(),
        1
    );
}
