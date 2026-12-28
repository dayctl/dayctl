use super::*;

#[test]
fn persists_changes_across_reopening_with_stable_ids() {
    let temp = TempDatabase::new();
    let text = "Žluťoučký 🐎 '); DROP TABLE events;--";

    let (first, second) = {
        let database = temp.open();
        assert_eq!(database.with(list).unwrap(), vec![]);
        let first = database.with(|c| create(c, timed(text))).unwrap();
        let second = database.with(|c| create(c, all_day())).unwrap();
        (first, second)
    };
    assert_ne!(first.id, second.id);
    validate_id(&first.id).unwrap();
    assert_eq!(first.content, timed(text));
    assert_eq!(second.content, all_day());

    let database = temp.open();
    let updated = database.with(|c| update(c, &first.id, all_day())).unwrap();
    assert_eq!(updated.id, first.id);
    let back = database
        .with(|c| update(c, &first.id, timed("Back")))
        .unwrap();
    assert_eq!(back.content, timed("Back"));
    drop(database);

    let database = temp.open();
    database.with(|c| delete(c, &first.id)).unwrap();
    drop(database);

    assert_eq!(temp.open().with(list).unwrap(), vec![second]);
}

#[test]
fn failed_mutations_leave_records_untouched() {
    let temp = TempDatabase::new();
    let database = temp.open();
    let event = database.with(|c| create(c, timed("Keep"))).unwrap();
    let missing = Uuid::new_v4().to_string();

    assert!(matches!(
        database.with(|c| update(c, &event.id, timed(" "))),
        Err(Error::Invalid(_))
    ));
    assert!(matches!(
        database.with(|c| update(c, &missing, timed("Other"))),
        Err(Error::NotFound)
    ));
    assert!(matches!(
        database.with(|c| delete(c, &missing)),
        Err(Error::NotFound)
    ));
    assert!(matches!(
        database.with(|c| delete(c, "1 OR 1=1")),
        Err(Error::Invalid(_))
    ));

    temp.raw()
        .execute_batch(
            "CREATE TRIGGER fail AFTER UPDATE ON events BEGIN SELECT RAISE(ABORT, 'no'); END;",
        )
        .unwrap();
    assert!(matches!(
        database.with(|c| update(c, &event.id, timed("Lost"))),
        Err(Error::Storage)
    ));
    assert_eq!(database.with(list).unwrap(), vec![event]);
}

#[test]
fn matches_the_typescript_validation_fixtures() {
    let fixtures: Value = serde_json::from_str(include_str!(
        "../../../../src/features/events/utils/eventValidation.fixtures.json"
    ))
    .unwrap();

    for case in fixtures["cases"].as_array().unwrap() {
        let input: EventInput = serde_json::from_value(case["input"].clone()).unwrap();

        match validate_event(input) {
            Ok(output) => assert_eq!(
                serde_json::to_value(output).unwrap(),
                case["output"],
                "{case}"
            ),
            Err(Error::Invalid(message)) => assert_eq!(case["error"], message, "{case}"),
            Err(error) => panic!("{error:?}"),
        }
    }

    for limit in fixtures["limits"].as_array().unwrap() {
        let text = limit["character"]
            .as_str()
            .unwrap()
            .repeat(limit["count"].as_u64().unwrap() as usize);
        let mut input = timed("Meeting");
        match limit["field"].as_str().unwrap() {
            "title" => input.title = text,
            "location" => input.location = Some(text),
            _ => input.description = Some(text),
        }

        assert_eq!(validate_event(input).is_ok(), limit["valid"], "{limit}");
    }
}

#[test]
#[ignore = "benchmark"]
fn benchmark() {
    for size in [100, 1_000, 10_000] {
        let temp = TempDatabase::new();
        temp.open().with(list).unwrap();
        let mut raw = temp.raw();
        let transaction = raw.transaction().unwrap();
        for _ in 0..size {
            transaction
                .execute(
                    "INSERT INTO events (id, title, all_day, starts_at, ends_at, description,
                     created_at, updated_at) VALUES (?1, 'Meeting', 0,
                     '2026-12-17T09:00:00.000Z', '2026-12-17T10:00:00.000Z', ?2, 'now', 'now')",
                    [Uuid::new_v4().to_string(), "x".repeat(200)],
                )
                .unwrap();
        }
        transaction.commit().unwrap();
        drop(raw);

        let database = temp.open();
        let started = Instant::now();
        database.with(|_| Ok(())).unwrap();
        let opening = started.elapsed();
        let started = Instant::now();
        assert_eq!(database.with(list).unwrap().len(), size);
        let listing = started.elapsed();
        let started = Instant::now();
        let event = database.with(|c| create(c, timed("New"))).unwrap();
        let creating = started.elapsed();
        let started = Instant::now();
        database
            .with(|c| update(c, &event.id, timed("Edit")))
            .unwrap();
        let updating = started.elapsed();
        let started = Instant::now();
        database.with(|c| delete(c, &event.id)).unwrap();
        println!(
            "{size}: open {opening:?}, list {listing:?}, create {creating:?}, update {updating:?}, delete {:?}",
            started.elapsed()
        );
    }
}
