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
