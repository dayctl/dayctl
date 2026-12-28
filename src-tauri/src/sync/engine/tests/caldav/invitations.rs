use super::*;

#[test]
fn an_answer_is_written_to_the_own_participation_when_the_server_schedules() {
    let invitation = |status: &str| {
        ics(
            "one",
            "One",
            &format!(
                "ORGANIZER:mailto:ada@example.test\r\n\
                 ATTENDEE;PARTSTAT={status}:mailto:me@example.test\r\n"
            ),
        )
    };
    let body = invitation("NEEDS-ACTION");
    let answered = invitation("ACCEPTED");
    let principal = response(
        "/dav/",
        "<current-user-principal><href>/dav/me/</href></current-user-principal>",
    );
    let home = response(
        "/dav/me/",
        "<c:calendar-home-set><href>/dav/</href></c:calendar-home-set>",
    );
    let addresses = response(
        "/dav/me/",
        "<c:calendar-user-address-set><href>mailto:me@example.test</href></c:calendar-user-address-set>",
    );
    let scheduling = |capabilities: &str| {
        DavServer::start(vec![
            multistatus(&principal),
            multistatus(&home),
            Reply::new("200 OK", &format!("DAV: {capabilities}\r\n"), b""),
            multistatus(&addresses),
        ])
    };
    let addresses_of = |capabilities: &str| {
        let server = scheduling(capabilities);
        let provider = CalDavProvider {
            loopback: Some(CalDavTransport::loopback(server.port)),
            rediscover: false,
            scheduling: true,
        };
        let mut credential = ProviderCredential::new("account", "user", "password".to_owned());
        provider.scheduling_addresses(&mut credential).unwrap()
    };
    assert_eq!(addresses_of("1, 3, calendar-access"), Some(Vec::new()));
    let found = addresses_of("1, calendar-access, calendar-auto-schedule").unwrap();
    assert_eq!(found, ["mailto:me@example.test"]);

    let mut replies = full("t1", &[("one.ics", "\"1\"", &body)]);
    replies.extend([
        token("t1"),
        resource("\"1\"", &body),
        resource("\"1\"", &body),
        Reply::status("204 No Content"),
        token("t2"),
        delta(
            "t2",
            &response("/dav/cal/one.ics", "<getetag>\"2\"</getetag>"),
        ),
    ]);
    let [_, loaded] = inventory(&[("one.ics", "\"2\"", &answered)]);
    replies.push(loaded);
    let fixture = fixture(replies);
    fixture.sync().unwrap();
    let event = fixture.event_id();
    let invitation = |fixture: &Fixture| {
        fixture
            .database
            .with(|connection| crate::events::invitations::get(connection, &event))
            .unwrap()
            .unwrap()
    };
    assert!(!invitation(&fixture).can_respond);
    fixture
        .database
        .with(|connection| {
            crate::accounts::repository::set_scheduling_addresses(
                connection,
                &fixture.account_id,
                &found,
            )
        })
        .unwrap();
    let before = invitation(&fixture);
    assert!(before.can_respond && !before.notification_optional);
    fixture
        .database
        .with(|connection| {
            crate::events::invitations::respond(
                connection,
                &event,
                crate::providers::InvitationResponse::Accepted,
                false,
                false,
            )
        })
        .unwrap();
    assert_eq!(fixture.sync().unwrap().outcome, SyncOutcome::Successful);
    let after = invitation(&fixture);
    assert_eq!(after.response.as_deref(), Some("accepted"));
    assert_eq!(after.stored, None);

    let requests = fixture.server.finish();
    let put = requests
        .iter()
        .find(|request| request.line.starts_with("PUT "))
        .unwrap();
    assert_eq!(put.header("if-match"), Some("\"1\""));
    let sent = String::from_utf8_lossy(&put.body);
    assert!(sent.contains("ATTENDEE;PARTSTAT=ACCEPTED:mailto:me@example.test"));
    assert!(sent.contains("X-KEEP:yes"));
}
