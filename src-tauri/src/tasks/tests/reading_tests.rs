use super::*;
use crate::events::range_request::RangeRequest;
use crate::tasks::model::CompletedCursor;

fn day(start: &str, end: &str, zone: &str) -> RangeRequest {
    RangeRequest {
        start_date: start.to_owned(),
        end_date: end.to_owned(),
        time_zone: zone.to_owned(),
    }
}

#[test]
fn completed_subtasks_stay_with_an_open_task() {
    let mut connection = database();
    let parent = task("Parent");
    let child = Task {
        completed_with_parent: false,
        ..done(&subtask(&parent, "Child"))
    };
    save(&mut connection, tasks(&[&parent, &child]));

    assert_eq!(reading::open(&mut connection).unwrap().tasks.len(), 2);
    let completed = reading::completed(&mut connection, None, None).unwrap();
    assert_eq!(completed.tasks, std::slice::from_ref(&child));

    save(&mut connection, tasks(&[&done(&parent), &child]));
    let completed = reading::completed(&mut connection, None, None).unwrap();
    assert_eq!(completed.tasks, [done(&parent), child]);
}

#[test]
fn completed_pages_do_not_skip_or_repeat_equal_timestamps() {
    let mut connection = database();
    let all: Vec<_> = (0..250)
        .map(|index| done(&task(&format!("Task {index}"))))
        .collect();
    save(&mut connection, tasks(&all.iter().collect::<Vec<_>>()));

    let mut seen = std::collections::BTreeSet::new();
    let mut before = None;
    loop {
        let page = reading::completed(&mut connection, None, before.as_ref()).unwrap();
        let Some(last) = page.tasks.last() else {
            break;
        };
        before = Some(CompletedCursor {
            completed_at: last.completed_at.clone().unwrap(),
            id: last.id.clone(),
        });
        for task in page.tasks {
            assert!(seen.insert(task.id));
        }
    }
    assert_eq!(seen.len(), all.len());
}

#[test]
fn completed_search_covers_titles_and_notes_in_any_case() {
    let mut connection = database();
    let mut noted = done(&task("Schůzka"));
    noted.notes = "PŘÍPRAVA podkladů".to_owned();
    save(&mut connection, tasks(&[&noted, &done(&task("Other"))]));

    let find = |connection: &mut Connection, query| {
        reading::completed(connection, Some(query), None)
            .unwrap()
            .tasks
            .len()
    };
    assert_eq!(find(&mut connection, "příprava schůzka"), 1);
    assert_eq!(find(&mut connection, "%"), 0);
}

#[test]
fn a_range_finds_completed_blocks_across_midnight_and_zones() {
    let mut connection = database();
    let finished = done(&task("Night work"));
    let open = task("Open");
    let night = block(
        &finished,
        "2027-03-27T22:30:00.000Z",
        "2027-03-28T01:30:00.000Z",
    );
    save(
        &mut connection,
        TaskChange {
            blocks: vec![
                night.clone(),
                block(
                    &open,
                    "2027-03-28T09:00:00.000Z",
                    "2027-03-28T10:00:00.000Z",
                ),
            ],
            ..tasks(&[&finished, &open])
        },
    );

    let mut found = |range| {
        reading::range(&mut connection, &range)
            .unwrap()
            .blocks
            .len()
    };
    assert_eq!(found(day("2027-03-27", "2027-03-28", "Europe/Prague")), 1);
    assert_eq!(found(day("2027-03-28", "2027-03-29", "Europe/Prague")), 1);
    assert_eq!(found(day("2027-03-29", "2027-03-30", "Europe/Prague")), 0);
    assert_eq!(
        found(day("2027-03-28", "2027-03-29", "America/Los_Angeles")),
        0
    );
    assert_eq!(
        found(day("2027-03-27", "2027-03-28", "America/Los_Angeles")),
        1
    );
}

#[test]
fn a_link_must_be_in_the_notes_of_its_task() {
    let mut connection = database();
    let mut linked = task("Linked");
    linked.notes = "See https://example.test/a".to_owned();
    save(&mut connection, tasks(&[&linked]));

    let has = |id: &str, url| reading::has_link(&connection, id, url).unwrap();
    assert!(has(&linked.id, "https://example.test/a"));
    assert!(!has(&linked.id, "https://example.test/b"));
    assert!(!has("missing", "https://example.test/a"));
}
