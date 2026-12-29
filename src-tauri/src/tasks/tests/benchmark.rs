use std::time::Instant;

use super::*;
use crate::database::Database;
use crate::events::range_request::RangeRequest;

fn stamp(day: usize, hour: usize) -> String {
    format!(
        "2027-{:02}-{:02}T{hour:02}:00:00.000Z",
        1 + day / 28 % 12,
        1 + day % 28
    )
}

fn dataset() -> TaskChange {
    let lists: Vec<_> = (0..40)
        .map(|index| TaskList {
            position: index,
            ..list(&format!("List {index}"))
        })
        .collect();
    let mut change = TaskChange::default();
    for index in 0..25_000_usize {
        let nested = index % 10 >= 7 && index < 5_000;
        let mut entry = task(&format!("Task number {index} with a usual title"));
        entry.notes = "word ".repeat(if index % 50 == 0 { 1_600 } else { 28 });
        entry.position = index as i64 * 1024;
        if nested {
            entry.parent_id = Some(change.tasks[index - index % 10].id.clone());
        } else {
            entry.list_id = (index % 5 != 0).then(|| lists[index % 40].id.clone());
            entry.tags = vec![format!("tag{}", index % 60)];
            entry.due_date = (index % 3 == 0).then(|| stamp(index % 336, 0)[..10].to_owned());
        }
        if index >= 5_000 {
            entry.completed_at = Some(stamp(index % 336, index % 24));
        } else if !nested && change.blocks.len() < 4_000 {
            for hour in [9, 14] {
                change.blocks.push(block(
                    &entry,
                    &stamp(index % 336, hour),
                    &stamp(index % 336, hour + 1),
                ));
            }
        }
        if (5_000..9_000).contains(&index) {
            change.blocks.push(block(
                &entry,
                &stamp(index % 336, 11),
                &stamp(index % 336, 12),
            ));
        }
        change.tasks.push(entry);
    }
    change.lists = lists;
    change
}

fn percentile(mut samples: Vec<std::time::Duration>) -> std::time::Duration {
    samples.sort();
    samples[samples.len() * 95 / 100]
}

#[test]
#[ignore = "measurement: cargo test --release task_benchmark -- --ignored --nocapture"]
fn task_benchmark() {
    let directory = std::env::temp_dir().join(format!("dayctl-tasks-{}", Uuid::new_v4()));
    let database = Database::new(directory.join("dayctl.sqlite3"));
    let change = dataset();
    let started = Instant::now();
    database.with(|c| saving::change(c, &change)).unwrap();
    println!(
        "seed {} tasks, {} blocks: {:?}",
        change.tasks.len(),
        change.blocks.len(),
        started.elapsed()
    );
    let measure = |name: &str, run: &dyn Fn() -> usize| {
        let mut size = 0;
        let samples = (0..30)
            .map(|_| {
                let started = Instant::now();
                size = run();
                started.elapsed()
            })
            .collect();
        println!("{name}: p95 {:?}, {} KiB", percentile(samples), size / 1024);
    };
    let bytes = |page| serde_json::to_vec(&page).unwrap().len();
    measure("list_tasks", &|| {
        bytes(database.with(reading::open).unwrap())
    });
    measure("list_completed_tasks", &|| {
        bytes(
            database
                .with(|c| reading::completed(c, None, None))
                .unwrap(),
        )
    });
    measure("search completed without a match", &|| {
        bytes(
            database
                .with(|c| reading::completed(c, Some("missing"), None))
                .unwrap(),
        )
    });
    measure("list_task_range, week", &|| {
        let range = RangeRequest {
            start_date: "2027-03-01".to_owned(),
            end_date: "2027-03-08".to_owned(),
            time_zone: "Europe/Prague".to_owned(),
        };
        bytes(database.with(|c| reading::range(c, &range)).unwrap())
    });
    let edited = done(&change.tasks[4_001]);
    measure("change one task", &|| {
        database
            .with(|c| saving::change(c, &tasks(&[&edited])))
            .unwrap();
        0
    });
    drop(database);
    std::fs::remove_dir_all(directory).unwrap();
}
