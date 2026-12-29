use super::*;

#[test]
fn stores_a_task_with_everything_that_belongs_to_it() {
    let mut connection = database();
    let work = list("Work");
    let mut parent = task("Plan the workshop");
    parent.list_id = Some(work.id.clone());
    parent.tags = vec!["errand".to_owned(), "team".to_owned()];
    let child = subtask(&parent, "Book a room");
    let time = block(
        &parent,
        "2027-01-03T09:00:00.000Z",
        "2027-01-03T10:00:00.000Z",
    );
    save(
        &mut connection,
        TaskChange {
            lists: vec![work.clone()],
            tasks: vec![child.clone(), parent.clone()],
            blocks: vec![time.clone()],
            ..Default::default()
        },
    );

    let page = reading::open(&mut connection).unwrap();
    assert_eq!(page.lists, [work]);
    assert_eq!(page.blocks, [time]);
    assert_eq!(page.tasks.len(), 2);
    assert!(page.tasks.contains(&parent) && page.tasks.contains(&child));
}

#[test]
fn a_refused_part_leaves_the_whole_change_unsaved() {
    let mut connection = database();
    let first = task("First");
    save(&mut connection, tasks(&[&first]));

    let renamed = Task {
        title: "Renamed".to_owned(),
        ..first.clone()
    };
    let missing = task("Never stored");
    refused(
        &mut connection,
        TaskChange {
            tasks: vec![renamed.clone()],
            blocks: vec![block(
                &missing,
                "2027-01-03T09:00:00.000Z",
                "2027-01-03T10:00:00.000Z",
            )],
            ..Default::default()
        },
    );
    connection
        .execute_batch(
            "CREATE TRIGGER fail AFTER INSERT ON task_tags BEGIN SELECT RAISE(ABORT, 'no'); END;",
        )
        .unwrap();
    refused(
        &mut connection,
        tasks(&[&Task {
            tags: vec!["late".to_owned()],
            ..renamed
        }]),
    );
}

#[test]
fn completion_covers_subtasks_and_undo_restores_every_record() {
    let mut connection = database();
    let parent = task("Parent");
    let child = subtask(&parent, "Child");
    let future = block(
        &parent,
        "2027-02-01T09:00:00.000Z",
        "2027-02-01T10:00:00.000Z",
    );
    save(
        &mut connection,
        TaskChange {
            tasks: vec![parent.clone(), child.clone()],
            blocks: vec![future.clone()],
            ..Default::default()
        },
    );
    let before = reading::open(&mut connection).unwrap();

    refused(&mut connection, tasks(&[&done(&parent)]));
    save(
        &mut connection,
        TaskChange {
            removed_blocks: vec![future.id.clone()],
            ..tasks(&[&done(&parent), &done(&child)])
        },
    );
    assert!(reading::open(&mut connection).unwrap().tasks.is_empty());
    refused(&mut connection, tasks(&[&child]));

    save(
        &mut connection,
        TaskChange {
            blocks: vec![future],
            ..tasks(&[&parent, &child])
        },
    );
    assert_eq!(reading::open(&mut connection).unwrap(), before);
}

#[test]
fn subtasks_have_one_level_and_no_time_blocks() {
    let mut connection = database();
    let parent = task("Parent");
    let child = subtask(&parent, "Child");
    let other = task("Other");
    save(&mut connection, tasks(&[&parent, &child, &other]));

    refused(&mut connection, tasks(&[&subtask(&child, "Grandchild")]));
    refused(
        &mut connection,
        tasks(&[&Task {
            parent_id: Some(other.id.clone()),
            ..parent.clone()
        }]),
    );
    refused(
        &mut connection,
        TaskChange {
            blocks: vec![block(
                &child,
                "2027-01-03T09:00:00.000Z",
                "2027-01-03T10:00:00.000Z",
            )],
            ..Default::default()
        },
    );
}

#[test]
fn tasks_survive_closing_and_reopening_the_database() {
    let temp = crate::database::tests::TempDatabase::new();
    let parent = task("Plan the workshop");
    let change = TaskChange {
        lists: vec![list("Work")],
        blocks: vec![block(
            &parent,
            "2027-01-03T09:00:00.000Z",
            "2027-01-03T10:00:00.000Z",
        )],
        ..tasks(&[&parent])
    };
    let saved = crate::database::Database::new(temp.path())
        .with(|connection| {
            saving::change(connection, &change)?;
            reading::open(connection)
        })
        .unwrap();
    assert_eq!(saved.tasks, [parent]);

    let reopened = crate::database::Database::new(temp.path())
        .with(reading::open)
        .unwrap();
    assert_eq!(reopened, saved);
}
