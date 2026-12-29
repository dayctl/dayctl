use super::*;
use crate::database::tests::seed_v4;

fn counts(connection: &Connection) -> Vec<(String, i64)> {
    let names: Vec<String> = connection
        .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table'
             AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'task%' ORDER BY name",
        )
        .unwrap()
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    names
        .into_iter()
        .map(|name| {
            let count = connection
                .query_row(&format!("SELECT count(*) FROM \"{name}\""), [], |row| {
                    row.get(0)
                })
                .unwrap();
            (name, count)
        })
        .collect()
}

#[test]
fn task_changes_never_reach_calendars_or_the_outbox() {
    let mut connection = database();
    seed_v4(&mut connection);
    let before = counts(&connection);
    let changes = connection.total_changes();
    let work = list("Work");
    let mut entry = task("Private work");
    entry.list_id = Some(work.id.clone());
    entry.tags = vec!["private".to_owned()];
    let time = block(
        &entry,
        "2027-01-03T09:00:00.000Z",
        "2027-01-03T10:00:00.000Z",
    );
    save(
        &mut connection,
        TaskChange {
            lists: vec![work.clone()],
            blocks: vec![time.clone()],
            ..tasks(&[&entry])
        },
    );
    save(&mut connection, tasks(&[&done(&entry)]));
    saving::rename_tag(&mut connection, "private", None).unwrap();
    save(
        &mut connection,
        TaskChange {
            removed_lists: vec![work.id],
            removed_tasks: vec![entry.id],
            removed_blocks: vec![time.id],
            ..Default::default()
        },
    );

    assert!(connection.total_changes() > changes);
    assert_eq!(counts(&connection), before);
}
