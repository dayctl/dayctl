use super::*;

#[test]
fn a_discard_confirmation_is_bound_to_the_exact_request() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    remove(&mut connection, &series, "20260324", "occurrence").unwrap();
    let every_other = json!({ "frequency": "daily", "interval": 2, "end": { "kind": "never" } });
    let event = day_event("x", "2026-03-23", "2026-03-24");
    let request = |connection: &Connection, scope: &str, original: &str, event: Value, extra| {
        update_request(connection, &series, original, scope, event, extra)
    };
    let asked = request(
        &connection,
        "series",
        "20260323",
        event.clone(),
        json!({ "recurrence": every_other }),
    );
    let consent = token(series_edit_request::update(&mut connection, &asked));
    let before = snapshot(&connection, &series);

    let variants = [
        request(
            &connection,
            "series",
            "20260323",
            day_event("renamed", "2026-03-23", "2026-03-24"),
            json!({ "recurrence": every_other, "discardConfirmation": consent }),
        ),
        request(
            &connection,
            "series",
            "20260323",
            event.clone(),
            json!({
                "recurrence": { "frequency": "daily", "interval": 3, "end": { "kind": "never" } },
                "discardConfirmation": consent,
            }),
        ),
        request(
            &connection,
            "following",
            "20260323",
            day_event("x", "2026-03-23", "2026-03-24"),
            json!({ "recurrence": every_other, "discardConfirmation": consent }),
        ),
        request(
            &connection,
            "series",
            "20260325",
            day_event("x", "2026-03-25", "2026-03-26"),
            json!({ "recurrence": every_other, "discardConfirmation": consent }),
        ),
    ];
    for variant in &variants {
        let other = token(series_edit_request::update(&mut connection, variant));
        assert_ne!(other, consent);
    }
    assert_eq!(snapshot(&connection, &series), before);

    let confirmed = request(
        &connection,
        "series",
        "20260323",
        event,
        json!({ "recurrence": every_other, "discardConfirmation": consent }),
    );
    assert_eq!(
        series_edit_request::update(&mut connection, &confirmed)
            .unwrap()
            .removed_exceptions,
        1
    );
}

#[test]
fn a_discard_confirmation_does_not_survive_a_change_of_the_series() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    remove(&mut connection, &series, "20260324", "occurrence").unwrap();
    let every_other = json!({ "frequency": "daily", "interval": 2, "end": { "kind": "never" } });
    let event = day_event("x", "2026-03-23", "2026-03-24");
    let asked = update_request(
        &connection,
        &series,
        "20260323",
        "series",
        event.clone(),
        json!({ "recurrence": every_other }),
    );
    let consent = token(series_edit_request::update(&mut connection, &asked));
    let seen = revision(&connection, &series);
    remove(&mut connection, &series, "20260330", "occurrence").unwrap();
    let before = snapshot(&connection, &series);

    let retry = update_request(
        &connection,
        &series,
        "20260323",
        "series",
        event,
        json!({
            "recurrence": every_other,
            "discardConfirmation": consent,
            "expectedRevision": seen,
        }),
    );

    assert_eq!(
        kind(series_edit_request::update(&mut connection, &retry)),
        MutationKind::Stale
    );
    assert_eq!(snapshot(&connection, &series), before);
}
