use super::*;

#[test]
fn an_event_deleted_before_it_was_sent_is_removed_without_a_conflict() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    fixture.delete(&event.id);

    fixture.sync();

    assert!(fixture.google.remote.lock().unwrap().events.is_empty());
    fixture.assert_settled();
}

#[test]
fn a_delete_waits_for_the_create_it_follows() {
    let fixture = Fixture::new();
    fixture.google.refuse(Some(500));
    let event = fixture.create("Draft");
    queued_during_send(&fixture, || fixture.delete(&event.id));
    fixture.sync();

    fixture.google.refuse(None);
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.execute("UPDATE calendar_sync_state SET retry_after = NULL");
    fixture.sync();

    assert!(fixture.google.remote.lock().unwrap().events.is_empty());
    fixture.assert_settled();
}

#[test]
fn deleting_an_event_google_already_deleted_completes() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    fixture.sync();
    fixture.delete(&event.id);
    fixture.google.refuse(Some(410));

    fixture.sync();

    fixture.assert_settled();
}

#[test]
fn a_delete_refused_temporarily_stays_queued() {
    for status in [429, 503] {
        let fixture = Fixture::new();
        let event = fixture.create("Draft");
        fixture.sync();
        fixture.delete(&event.id);
        fixture.google.refuse(Some(status));
        fixture.sync();
        assert_eq!(
            fixture.count("SELECT count(*) FROM sync_outbox WHERE status = 'retry'"),
            1,
            "{status}"
        );

        fixture.google.refuse(None);
        fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
        fixture.execute("UPDATE calendar_sync_state SET retry_after = NULL");
        fixture.sync();

        assert!(fixture.google.remote.lock().unwrap().events.is_empty());
        fixture.assert_settled();
    }
}

#[test]
fn signing_in_again_keeps_queued_changes_and_another_account_gets_none() {
    let fixture = Fixture::new();
    fixture.create("Draft");
    fixture.execute("UPDATE accounts SET status = 'revoked'");
    let sign_in = |subject: &str| {
        fixture
            .database
            .with(|connection| {
                crate::accounts::repository::upsert_google(
                    connection,
                    subject,
                    "p@example.com",
                    None,
                )
            })
            .unwrap()
            .id
    };

    let other = sign_in("someone-else");
    assert_ne!(other, fixture.account);
    assert_eq!(
        fixture.count(
            "SELECT count(*) FROM sync_outbox WHERE account_id IN
             (SELECT id FROM accounts WHERE provider_subject = 'someone-else')"
        ),
        0
    );

    assert_eq!(sign_in("s"), fixture.account);
    fixture.sync();

    assert_eq!(fixture.google.only_event()["summary"], "Draft");
    fixture.assert_settled();
}
