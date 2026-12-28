use super::*;

fn input(calendar: &str, title: &str) -> EventInput {
    EventInput {
        calendar_id: Some(calendar.to_owned()),
        title: title.to_owned(),
        all_day: false,
        starts_at: "2026-12-20T09:00:00.000Z".into(),
        ends_at: "2026-12-20T10:00:00.000Z".into(),
        location: None,
        description: None,
    }
}

fn change(title: &str) -> EventChange {
    EventChange {
        event: input("", title),
        changed: None,
        recurrence: None,
    }
}

#[test]
fn a_lost_create_response_never_creates_a_second_event() {
    let stored: Arc<Mutex<Vec<Value>>> = Arc::default();
    let remote = stored.clone();
    let fixture = fixture(
        Box::new(move |method, path, body, _| {
            let mut stored = remote.lock().unwrap();
            match (method, path) {
                ("POST", "me/calendars/remote-calendar/events") => {
                    let mut created = body.clone();
                    created["id"] = "immutable".into();
                    created["type"] = "singleInstance".into();
                    created["@odata.etag"] = "e1".into();
                    stored.push(created);
                    (504, Value::Null)
                }
                ("GET", path) if path.starts_with("me/calendars/remote-calendar/events?") => {
                    (200, json!({ "value": *stored }))
                }
                ("GET", "me/calendars") => calendars(),
                ("GET", path) if path.contains("/shared/") => empty("BASE/delta-shared"),
                _ => (
                    200,
                    json!({ "value": *stored, "@odata.deltaLink": "BASE/delta" }),
                ),
            }
        }),
        true,
    );
    let resolver = OutlookProvider::with_api(
        GraphApi::with_base(&fixture.graph.base).unwrap(),
        None,
        true,
    );
    let key = Uuid::new_v4().to_string();
    let mut credential = ProviderCredential::new("account", "subject", "token".into());
    let lost = resolver.create_event(
        &mut credential,
        "remote-calendar",
        &change("New"),
        None,
        &key,
    );
    assert_eq!(lost.unwrap_err().kind, ProviderErrorKind::Network);
    assert_eq!(stored.lock().unwrap()[0]["transactionId"], key.as_str());

    let found = resolver
        .create_event(
            &mut credential,
            "remote-calendar",
            &change("New"),
            Some(&change("New")),
            &key,
        )
        .unwrap();
    assert_eq!(found.provider_event_id, "immutable");
    assert_eq!(fixture.graph.calls("POST"), 1);

    let changed = resolver.create_event(
        &mut credential,
        "remote-calendar",
        &change("Other"),
        Some(&change("Different")),
        &key,
    );
    assert_eq!(changed.unwrap_err().reason, SyncReason::RemoteChanged);

    fixture
        .database
        .with(|connection| {
            let event =
                crate::events::repository::create(connection, input(&fixture.calendar, "New"))?;
            connection.execute(
                "UPDATE sync_outbox SET status = 'failed' WHERE event_id = ?1",
                [&event.id],
            )?;
            stored.lock().unwrap()[0]["transactionId"] = event.id.into();
            Ok(())
        })
        .unwrap();
    fixture.sync().unwrap();
    assert_eq!(fixture.titles(), ["New"]);
}

#[test]
fn writes_are_conditional_and_a_released_build_sends_none() {
    let etag = Mutex::new("e1".to_owned());
    let fixture = fixture(
        Box::new(move |method, _, body, _| {
            let mut etag = etag.lock().unwrap();
            match method {
                "PATCH" => {
                    *etag = "e2".into();
                    let mut event = plain("a", "", "e2");
                    event["subject"] = body["subject"].clone();
                    (200, event)
                }
                "DELETE" => (204, Value::Null),
                _ => (200, plain("a", "Alpha", &etag)),
            }
        }),
        false,
    );
    let provider = |writes| {
        OutlookProvider::with_api(
            GraphApi::with_base(&fixture.graph.base).unwrap(),
            None,
            writes,
        )
    };
    let mut credential = ProviderCredential::new("account", "subject", "token".into());
    let released = provider(false);
    let refused = released.update_event(&mut credential, "c", "a", &change("B"), "e1");
    assert_eq!(refused.unwrap_err().kind, ProviderErrorKind::Permission);
    assert!(
        released
            .delete_event(&mut credential, "c", "a", "e1")
            .is_err()
    );
    assert_eq!(fixture.graph.log.lock().unwrap().len(), 0);

    let tested = provider(true);
    let stale = tested.update_event(&mut credential, "c", "a", &change("B"), "old");
    assert_eq!(stale.unwrap_err().kind, ProviderErrorKind::Conflict);
    assert_eq!(fixture.graph.calls("PATCH"), 0);
    let updated = tested
        .update_event(&mut credential, "c", "a", &change("B"), "e1")
        .unwrap();
    assert_eq!(updated.etag.as_deref(), Some("e2"));
    assert!(
        tested
            .delete_event(&mut credential, "c", "a", "e1")
            .is_err()
    );
    assert_eq!(fixture.graph.calls("DELETE"), 0);
    tested
        .delete_event(&mut credential, "c", "a", "e2")
        .unwrap();
    assert_eq!(fixture.graph.calls("DELETE"), 1);
}
