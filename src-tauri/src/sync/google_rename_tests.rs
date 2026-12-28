mod fixture;
use fixture::fixture;

use crate::calendars::model::{AccessLevel, RenameScope};
use crate::calendars::repository;

const OWNER: &str = r#"{"items":[{"id":"team","summary":"Team","accessRole":"owner"}]}"#;
const RENAMED: &str = r#"{"items":[{"id":"team","summary":"Team (remote)","accessRole":"owner"}]}"#;
const PERSONAL: &str =
    r#"{"items":[{"id":"team","summary":"Team","summaryOverride":"Mine","accessRole":"reader"}]}"#;

#[test]
fn a_rename_made_in_google_reaches_the_calendar_on_sync() {
    let fixture = fixture(RENAMED, AccessLevel::Owner, RenameScope::Shared, 200);
    fixture.sync();
    let calendar = fixture.calendar();
    assert_eq!(calendar.name, "Team (remote)");
    assert!(!calendar.rename_pending);
    assert!(fixture.patches().is_empty());
}

#[test]
fn a_personal_display_name_wins_over_the_shared_name() {
    let fixture = fixture(PERSONAL, AccessLevel::Reader, RenameScope::Personal, 200);
    fixture.sync();
    let calendar = fixture.calendar();
    assert_eq!(calendar.name, "Mine");
    assert_eq!(calendar.rename_scope, None);
}

#[test]
fn google_calendars_and_local_calendars_cannot_be_renamed_remotely() {
    let shared = fixture(OWNER, AccessLevel::Owner, RenameScope::Shared, 200);
    assert!(shared.rename("Nope").is_err());
    let local = shared.database.with(repository::list).unwrap();
    let local = local
        .iter()
        .find(|calendar| calendar.account_id.is_none())
        .unwrap();
    let id = local.id.clone();
    assert!(
        shared
            .database
            .with(|connection| {
                repository::update_presentation(
                    connection,
                    crate::calendars::model::CalendarUpdate {
                        id,
                        name: Some("Nope".into()),
                        color: None,
                        visible: None,
                        is_default: None,
                    },
                )
                .map(|_| ())
            })
            .is_err()
    );
}

#[test]
fn a_google_rename_queued_by_an_earlier_version_is_returned_without_a_request() {
    let fixture = fixture(OWNER, AccessLevel::Owner, RenameScope::Shared, 200);
    fixture
        .database
        .with(|connection| {
            connection.execute(
                "UPDATE calendars SET name = 'Crew', pending_name = 'Crew' WHERE source = 'google'",
                [],
            )?;
            Ok(())
        })
        .unwrap();
    fixture.sync();
    let calendar = fixture.calendar();
    assert_eq!(calendar.name, "Team");
    assert!(!calendar.rename_pending);
    assert!(calendar.rename_failed);
    assert!(fixture.patches().is_empty());
}
