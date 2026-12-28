use super::*;

fn conflicting(scope: &str, deletion: bool) -> Fixture {
    let fixture = Fixture::new();
    series(&fixture);
    let target = instance(&fixture, "14");
    if deletion {
        delete(&fixture, &target, scope);
    } else {
        edit(&fixture, &target, scope, "Planning", 9);
    }
    let remote = fixture.google.event("weekly_20261214");
    fixture.google.seed(remote);
    fixture.sync();
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
    fixture
}

#[test]
fn keeping_a_series_edit_applies_it_at_its_original_scope() {
    let fixture = conflicting("series", false);

    resolve(&fixture, ConflictResolution::KeepLocal);
    retry(&fixture);

    assert_eq!(fixture.google.event("weekly")["summary"], "Planning");
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
}

#[test]
fn keeping_a_series_deletion_removes_the_whole_series() {
    let fixture = conflicting("series", true);

    resolve(&fixture, ConflictResolution::KeepLocal);
    retry(&fixture);

    assert!(
        !fixture
            .google
            .remote
            .lock()
            .unwrap()
            .events
            .contains_key("weekly")
    );
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
}

#[test]
fn using_google_drops_a_series_change_without_writing() {
    let fixture = conflicting("following", false);
    let writes = fixture.google.writes();

    resolve(&fixture, ConflictResolution::UseRemote);
    retry(&fixture);

    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
}
