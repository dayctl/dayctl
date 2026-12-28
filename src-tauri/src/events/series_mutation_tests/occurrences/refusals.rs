use super::*;

fn move_to_google_calendar(connection: &mut Connection, series: &str) {
    let account = "12345678-1234-1234-1234-123456789012";
    connection
        .execute(
            "INSERT INTO accounts (id, provider, provider_subject, email, status, created_at, updated_at)
             VALUES (?1, 'google', 'subject', 'a@example.test', 'connected', 'c', 'u')",
            [account],
        )
        .unwrap();
    calendars::sync_external(
        connection,
        account,
        vec![ExternalCalendar {
            rename_scope: None,
            provider_calendar_id: "remote".to_owned(),
            name: "Remote".to_owned(),
            access_level: AccessLevel::Owner,
            color: None,
        }],
    )
    .unwrap();
    connection
        .execute(
            "UPDATE event_series SET calendar_id = (SELECT id FROM calendars WHERE source = 'google') WHERE id = ?1",
            [series],
        )
        .unwrap();
}

#[test]
fn identities_are_validated_before_anything_is_written() {
    let mut connection = memory();
    let series = daily(&mut connection, counted(3));
    let event = day_event("x", "2026-03-23", "2026-03-24");

    for original in ["2026-03-24", "20260324T090000", "", "20261340"] {
        assert_eq!(
            kind(change(
                &mut connection,
                &series,
                original,
                "occurrence",
                event.clone()
            )),
            MutationKind::InvalidOccurrence
        );
    }
    for original in ["20260322", "20260401"] {
        assert_eq!(
            kind(change(
                &mut connection,
                &series,
                original,
                "series",
                event.clone()
            )),
            MutationKind::Stale
        );
    }
    assert_eq!(
        kind(change(
            &mut connection,
            "not-a-uuid",
            "20260324",
            "series",
            event.clone()
        )),
        MutationKind::InvalidOccurrence
    );
    assert_eq!(
        kind(remove(
            &mut connection,
            "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e",
            "20260324",
            "series"
        )),
        MutationKind::Stale
    );
    assert_eq!(count(&connection, "event_exceptions"), 0);
    assert_eq!(
        rule(&connection, &series).as_deref(),
        Some("FREQ=DAILY;COUNT=3")
    );
}

#[test]
fn calendars_that_cannot_be_written_refuse_every_scope() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    let event = day_event("x", "2026-03-24", "2026-03-25");

    connection
        .execute(
            "UPDATE calendars SET access_level = 'reader' WHERE id = ?1",
            [LOCAL],
        )
        .unwrap();
    for scope in ["occurrence", "following", "series"] {
        assert_eq!(
            kind(change(
                &mut connection,
                &series,
                "20260324",
                scope,
                event.clone()
            )),
            MutationKind::Permission
        );
        assert_eq!(
            kind(remove(&mut connection, &series, "20260324", scope)),
            MutationKind::Permission
        );
    }
    connection
        .execute(
            "UPDATE calendars SET access_level = 'owner' WHERE id = ?1",
            [LOCAL],
        )
        .unwrap();
    move_to_google_calendar(&mut connection, &series);
    assert_eq!(
        kind(remove(&mut connection, &series, "20260324", "series")),
        MutationKind::Unsupported
    );
    assert_eq!(count(&connection, "event_series"), 1);
    assert_eq!(count(&connection, "event_exceptions"), 0);
}

#[test]
fn an_occurrence_cannot_change_the_repeat_pattern() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    let weekly = json!({ "frequency": "weekly", "interval": 1, "end": { "kind": "never" } });
    let request = update_request(
        &connection,
        &series,
        "20260324",
        "occurrence",
        day_event("x", "2026-03-24", "2026-03-25"),
        json!({ "recurrence": weekly }),
    );

    assert_eq!(
        kind(series_edit_request::update(&mut connection, &request)),
        MutationKind::Unsupported
    );
    assert_eq!(count(&connection, "event_exceptions"), 0);
}

#[test]
fn ordinary_event_commands_cannot_reach_series_or_exceptions() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    remove(&mut connection, &series, "20260324", "occurrence").unwrap();
    let input = serde_json::from_value(json!({
        "title": "Hijack", "startsAt": "2026-03-23T09:00:00.000Z", "endsAt": "2026-03-23T10:00:00.000Z",
    }))
    .unwrap();

    assert!(repository::update(&mut connection, &series, input).is_err());
    assert!(repository::delete(&mut connection, &series).is_err());
    assert!(repository::delete(&mut connection, &format!("{series}/20260324")).is_err());

    assert_eq!(count(&connection, "event_series"), 1);
    assert_eq!(exceptions(&connection, &series), ["20260324"]);
}
