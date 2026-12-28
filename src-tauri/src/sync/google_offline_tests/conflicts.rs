use super::*;

#[test]
fn an_occurrence_changed_elsewhere_is_not_overwritten() {
    let (fixture, id) = unsent();
    assert!(change(&fixture, &id, 15, "occurrence", "Swim", 11));
    fixture.google.remote.lock().unwrap().lose_responses = true;
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    let mut other = instances(&fixture)
        .into_iter()
        .find(|event| {
            event["originalStartTime"]["dateTime"]
                .as_str()
                .unwrap()
                .starts_with("2026-12-15")
        })
        .unwrap();
    other["summary"] = json!("Elsewhere");
    let other_id = other["id"].as_str().unwrap().to_owned();
    fixture.google.seed(other);

    retry(&fixture);
    retry(&fixture);

    assert_eq!(fixture.google.event(&other_id)["summary"], "Elsewhere");
    assert_eq!(fixture.count(CONFLICTS), 1);
}

#[test]
fn a_failed_occurrence_change_is_reported_on_that_occurrence_only() {
    let (fixture, id) = unsent();
    assert!(change(&fixture, &id, 15, "occurrence", "Swim", 11));
    fixture.execute(
        "UPDATE sync_outbox SET status = 'failed'
         WHERE json_extract(mutation, '$.mutation.kind') = 'occurrence'",
    );

    let states: Vec<_> = library(&fixture)
        .iter()
        .map(|event| event["syncState"].as_str().unwrap().to_owned())
        .collect();

    assert_eq!(states, ["pending", "failed", "pending"]);
}

#[test]
fn keeping_the_local_series_keeps_its_queued_occurrence_changes() {
    let (fixture, id) = unsent();
    assert!(change(&fixture, &id, 15, "occurrence", "Swim", 11));
    fixture.google.remote.lock().unwrap().lose_responses = true;
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    let mut master = fixture
        .google
        .remote
        .lock()
        .unwrap()
        .events
        .values()
        .find(|event| event.get("recurrence").is_some())
        .cloned()
        .unwrap();
    master["summary"] = json!("Elsewhere");
    fixture.google.seed(master);
    retry(&fixture);
    assert_eq!(fixture.count(CONFLICTS), 1);

    resolve(&fixture, ConflictResolution::KeepLocal);
    retry(&fixture);
    retry(&fixture);

    fixture.assert_settled();
    assert!(
        instances(&fixture)
            .iter()
            .any(|event| event["summary"] == "Swim")
    );
}
