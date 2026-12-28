mod fixture;
use fixture::fixture;

use std::sync::Mutex;

use serde_json::Value;

use super::*;
use crate::providers::{AccessChange, GrantedRole, InvitationResponse};

type Log = Arc<Mutex<Vec<(String, String, String, Value)>>>;

#[test]
fn a_stored_answer_is_sent_once_and_a_changed_invitation_asks_again() {
    let fixture = fixture();
    fixture.sync();
    let invitation = fixture.invitation();
    assert!(invitation.can_respond && invitation.notification_optional && !invitation.repeats);
    assert_eq!(invitation.response.as_deref(), Some("needsAction"));
    assert_eq!(invitation.attendees.len(), 2);
    assert_eq!(
        invitation.meeting_url.as_deref(),
        Some("https://meet.example.test/abc")
    );

    fixture.respond(InvitationResponse::Accepted, true);
    assert_eq!(fixture.invitation().stored.unwrap().status, "pending");
    let pending = fixture
        .database
        .with(crate::accounts::repository::list)
        .unwrap()
        .remove(0);
    assert_eq!(pending.pending_count, 1);
    fixture.sync();
    let patches = fixture.patches();
    assert_eq!(patches.len(), 1);
    assert!(patches[0].1.contains("sendUpdates=all"));
    assert_eq!(patches[0].2, "\"1\"");
    assert_eq!(
        patches[0].3,
        json!({ "attendeesOmitted": true, "attendees": [{ "email": "me@example.test",
            "self": true, "responseStatus": "accepted", "comment": "kept" }] })
    );
    let answered = fixture.invitation();
    assert_eq!(answered.response.as_deref(), Some("accepted"));
    assert_eq!(answered.stored, None);

    fixture.respond(InvitationResponse::Declined, false);
    {
        let mut remote = fixture.remote.lock().unwrap();
        remote["start"]["dateTime"] = "2026-12-17T08:00:00Z".into();
        remote["etag"] = "\"3\"".into();
    }
    fixture.sync();
    assert_eq!(fixture.patches().len(), 1);
    assert_eq!(fixture.invitation().stored.unwrap().status, "outdated");
    fixture.respond(InvitationResponse::Declined, false);
    fixture.sync();
    let patches = fixture.patches();
    assert_eq!(patches.len(), 2);
    assert!(patches[1].1.contains("sendUpdates=none"));
    assert_eq!(patches[1].2, "\"3\"");
}

#[test]
fn access_is_managed_only_with_permission_and_never_for_the_own_account() {
    let fixture = fixture();
    let access = |change: Option<&AccessChange>| {
        fixture
            .engine
            .calendar_access_with(&fixture.calendar, change, Some("token"))
    };
    fixture
        .database
        .with(|connection| {
            connection.execute(
                "UPDATE calendars SET access_level = 'owner' WHERE id = ?1",
                [&fixture.calendar],
            )?;
            Ok(())
        })
        .unwrap();
    assert!(access(None).is_err());
    assert!(fixture.log.lock().unwrap().is_empty());

    fixture
        .database
        .with(|connection| {
            crate::accounts::repository::set_manages_calendars(connection, &fixture.account, true)
        })
        .unwrap();
    let rules = access(None).unwrap();
    assert_eq!(rules.len(), 2);
    assert!(!rules[0].editable && rules[1].editable);

    let invite = |address: &str| AccessChange::Invite {
        address: address.to_owned(),
        role: GrantedRole::Writer,
        notify: true,
    };
    assert!(access(Some(&invite("not an address"))).is_err());
    access(Some(&invite("eve@example.test"))).unwrap();
    let own = AccessChange::Remove {
        id: "user:user@example.test".to_owned(),
    };
    assert!(access(Some(&own)).is_err());
    let bob = AccessChange::Remove {
        id: "user:bob@example.test".to_owned(),
    };
    access(Some(&bob)).unwrap();

    let log = fixture.log.lock().unwrap();
    let changes: Vec<_> = log
        .iter()
        .filter(|(method, ..)| method != "GET")
        .map(|(method, url, _, body)| (method.as_str(), url.as_str(), body.clone()))
        .collect();
    assert_eq!(changes.len(), 2);
    assert_eq!(changes[0].0, "POST");
    assert!(changes[0].1.contains("sendNotifications=true"));
    assert_eq!(
        changes[0].2,
        json!({ "role": "writer", "scope": { "type": "user", "value": "eve@example.test" } })
    );
    assert_eq!(changes[1].0, "DELETE");
    assert!(changes[1].1.contains("bob"));
}
