use super::*;

#[test]
fn deleting_a_list_keeps_its_tasks_and_deleting_a_task_removes_its_parts() {
    let mut connection = database();
    let home = list("Home");
    let mut parent = task("Parent");
    parent.list_id = Some(home.id.clone());
    parent.tags = vec!["errand".to_owned()];
    save(
        &mut connection,
        TaskChange {
            lists: vec![home.clone()],
            blocks: vec![block(
                &parent,
                "2027-01-03T09:00:00.000Z",
                "2027-01-03T10:00:00.000Z",
            )],
            ..tasks(&[&parent, &subtask(&parent, "Child")])
        },
    );
    refused(
        &mut connection,
        TaskChange {
            lists: vec![list("home")],
            ..Default::default()
        },
    );

    save(
        &mut connection,
        TaskChange {
            removed_lists: vec![home.id],
            ..Default::default()
        },
    );
    let page = reading::open(&mut connection).unwrap();
    assert_eq!(page.tasks.len(), 2);
    assert!(page.tasks.iter().all(|task| task.list_id.is_none()));

    save(
        &mut connection,
        TaskChange {
            removed_tasks: vec![parent.id],
            ..Default::default()
        },
    );
    for table in ["tasks", "task_tags", "task_time_blocks"] {
        let count: i64 = connection
            .query_row(&format!("SELECT count(*) FROM {table}"), [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(count, 0, "{table}");
    }
}

#[test]
fn renaming_a_tag_merges_it_with_an_existing_one() {
    let mut connection = database();
    let mut both = task("Both");
    both.tags = vec!["errand".to_owned(), "shop".to_owned()];
    let mut finished = done(&task("Finished"));
    finished.tags = vec!["shop".to_owned()];
    save(&mut connection, tasks(&[&both, &finished]));

    assert!(saving::rename_tag(&mut connection, "shop", Some("two words")).is_err());
    saving::rename_tag(&mut connection, "SHOP", Some("errand")).unwrap();
    assert_eq!(
        reading::open(&mut connection).unwrap().tasks[0].tags,
        ["errand"]
    );
    let completed = reading::completed(&mut connection, None, None).unwrap();
    assert_eq!(completed.tasks[0].tags, ["errand"]);

    saving::rename_tag(&mut connection, "errand", None).unwrap();
    assert!(
        reading::open(&mut connection).unwrap().tasks[0]
            .tags
            .is_empty()
    );
}

#[test]
fn renaming_a_tag_covers_every_spelling_beyond_ascii() {
    let mut connection = database();
    let tagged = |title: &str, tags: &[&str]| Task {
        tags: tags.iter().map(|tag| (*tag).to_owned()).collect(),
        ..task(title)
    };
    let open = tagged("Open", &["émile", "ŘÍJEN"]);
    let finished = done(&tagged("Finished", &["ÉMILE"]));
    let other = tagged("Other", &["emile"]);
    save(&mut connection, tasks(&[&open, &finished, &other]));
    let tags = |connection: &mut Connection, id: &str| {
        let mut page = reading::open(connection).unwrap().tasks;
        page.append(&mut reading::completed(connection, None, None).unwrap().tasks);
        page.into_iter().find(|task| task.id == id).unwrap().tags
    };

    saving::rename_tag(&mut connection, "Émile", Some("Émilie")).unwrap();
    assert_eq!(tags(&mut connection, &open.id), ["Émilie", "ŘÍJEN"]);
    assert_eq!(tags(&mut connection, &finished.id), ["Émilie"]);
    assert_eq!(tags(&mut connection, &other.id), ["emile"]);

    saving::rename_tag(&mut connection, "émilie", Some("říjen")).unwrap();
    assert_eq!(tags(&mut connection, &open.id), ["říjen"]);
    assert_eq!(tags(&mut connection, &finished.id), ["říjen"]);

    saving::rename_tag(&mut connection, "Říjen", Some("ŘÍJEN")).unwrap();
    assert_eq!(tags(&mut connection, &open.id), ["ŘÍJEN"]);

    saving::rename_tag(&mut connection, "říjen", None).unwrap();
    assert!(tags(&mut connection, &open.id).is_empty());
}

#[test]
fn spellings_of_one_tag_that_an_earlier_version_joined_are_read_once() {
    let mut connection = database();
    let mut both = task("Both");
    both.tags = vec!["Émile".to_owned()];
    save(&mut connection, tasks(&[&both]));
    connection
        .execute(
            "INSERT INTO task_tags (task_id, tag) VALUES (?1, 'émile')",
            [&both.id],
        )
        .unwrap();

    let read = reading::open(&mut connection).unwrap().tasks.remove(0);
    assert_eq!(read.tags.len(), 1);
    save(&mut connection, tasks(&[&read]));
}
