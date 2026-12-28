use super::*;

#[test]
fn single_occurrences_of_an_unsent_series_change_offline_then_reach_google() {
    let (fixture, id) = unsent();
    assert!(change(&fixture, &id, 15, "occurrence", "Swim", 11));
    assert!(change(&fixture, &id, 15, "occurrence", "Run", 12));
    assert!(remove(&fixture, &id, 16, "occurrence"));
    assert_eq!(fixture.count(OCCURRENCES), 2);
    let expected = rows(&[("2026-12-14T09:00", "Gym"), ("2026-12-15T12:00", "Run")]);
    assert_eq!(shown(&fixture), expected);
    assert_eq!(fixture.google.writes(), 0);

    let restarted = Arc::new(Database::new(fixture.database_path()));
    let api = GoogleApi::with_base_url(&fixture.google.base(), false).unwrap();
    SyncEngine::with_api(restarted, api)
        .sync_account_with_credential(&fixture.account, "token")
        .unwrap();
    fixture.sync();

    fixture.assert_settled();
    assert_eq!(shown(&fixture), expected);
    let remote = instances(&fixture);
    assert_eq!(remote.len(), 3);
    let second = remote
        .iter()
        .find(|event| event["summary"] == "Run")
        .unwrap();
    assert_eq!(second["start"]["dateTime"], "2026-12-15T12:00:00.000Z");
    assert_eq!(
        remote
            .iter()
            .filter(|event| event["status"] == "cancelled")
            .count(),
        1
    );
}

#[test]
fn queued_occurrence_changes_wait_while_the_series_cannot_be_created() {
    let (fixture, id) = unsent();
    assert!(change(&fixture, &id, 15, "occurrence", "Swim", 11));
    fixture.google.refuse(Some(400));
    fixture.sync();
    fixture.sync();

    assert_eq!(fixture.count(OCCURRENCES), 1);
    assert!(instances(&fixture).is_empty());
    assert_eq!(fixture.count(CONFLICTS), 0);
}

#[test]
fn a_lost_creation_response_still_applies_the_occurrence_change_once() {
    let (fixture, id) = unsent();
    assert!(change(&fixture, &id, 15, "occurrence", "Swim", 11));
    fixture.google.remote.lock().unwrap().lose_responses = true;
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    retry(&fixture);
    retry(&fixture);

    fixture.assert_settled();
    assert_eq!(instances(&fixture).len(), 3);
    assert_eq!(
        instances(&fixture)
            .iter()
            .filter(|event| event["summary"] == "Swim")
            .count(),
        1
    );
}

#[test]
fn changes_that_would_misplace_a_queued_occurrence_change_are_refused() {
    let (fixture, id) = unsent();
    assert!(change(&fixture, &id, 15, "occurrence", "Swim", 11));

    assert!(!change(&fixture, &id, 14, "series", "Later", 13));
    assert!(!change(&fixture, &id, 15, "following", "Later", 11));
    assert!(!remove(&fixture, &id, 15, "following"));
    assert!(remove(&fixture, &id, 15, "series"));
    assert_eq!(fixture.count(OCCURRENCES), 0);
    fixture.sync();
    assert!(fixture.google.remote.lock().unwrap().events.is_empty());
}

#[test]
fn search_and_timeline_list_an_unsent_series_by_its_occurrences() {
    let (fixture, id) = unsent();
    assert!(change(&fixture, &id, 15, "occurrence", "Swim", 11));

    let listed = library(&fixture);

    assert_eq!(
        listed.len(),
        3,
        "the queued series event itself is not listed"
    );
    assert_eq!(listed[1]["id"], format!("{id}/20261215T100000"));
    assert_eq!(listed[1]["title"], "Swim");
    assert_eq!(listed[1]["occurrence"]["seriesId"], id);
    assert_eq!(listed[1]["occurrence"]["pending"], true);
    assert!(listed.iter().all(|event| event["syncState"] == "pending"));

    fixture.sync();

    let listed = library(&fixture);
    assert_eq!(listed.len(), 3);
    assert!(listed.iter().all(|event| event.get("syncState").is_none()));
}
