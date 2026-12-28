use super::*;

#[test]
fn production_sync_succeeds_on_recovered_databases_without_resetting_cursors() {
    for version in [10, 12] {
        let monthly = [
            instance("monthly", "2026-12-14", "Rent", 9, 0),
            instance("monthly", "2027-01-14", "Rent", 9, 0),
        ];
        let yearly = [
            all_day_instance("yearly", "2026-12-20", "Anniversary", "2026-12-21"),
            all_day_instance("yearly", "2027-12-20", "Anniversary", "2027-12-21"),
        ];
        let timed = [
            instance("weekly", "2026-12-16", "Review", 14, 30),
            plain("plain", "Lunch"),
        ];
        let (base, worker) = serve(vec![
            ("syncToken=", page(&monthly, None, Some("next-1"))),
            ("syncToken=", page(&yearly, None, Some("next-2"))),
            ("syncToken=", page(&timed, None, Some("next-3"))),
        ]);
        let (database, engine, account, _fixture) = recovered_engine(&base, version);

        let report = engine
            .sync_account_with_credential(&account, "token")
            .unwrap();

        worker.join().unwrap();
        assert_eq!(report.outcome, SyncOutcome::Successful, "version {version}");
        assert!(report.failures.is_empty());
        assert_eq!((report.full_syncs, report.incremental_syncs), (0, 3));
        assert_eq!(report.inserted, 6);
        assert_eq!(cursor_counts(&database), (3, 0));
        let titles = visible(&database, "2026-12-14", "2027-01-20", "UTC");
        for title in ["Rent", "Anniversary", "Review", "Lunch"] {
            assert!(titles.iter().any(|(found, _)| found == title), "{title}");
        }
        let yearly_instances = visible(&database, "2027-12-19", "2027-12-22", "UTC");
        assert_eq!(yearly_instances.len(), 1);
    }
}

#[test]
fn an_account_level_database_error_is_reported_with_its_stage_and_category() {
    let (database, engine, _account, _fixture) = recovered_engine("http://127.0.0.1:1/", 12);
    database.with(|_| Ok(())).unwrap();
    database
        .with(|connection| {
            connection.execute_batch(
                "PRAGMA legacy_alter_table = ON;
                 ALTER TABLE accounts RENAME COLUMN provider_authority TO authority_drifted;",
            )?;
            Ok(())
        })
        .unwrap();

    let report = engine.sync_all_connected().unwrap();

    assert_eq!(report.outcome, SyncOutcome::Failed);
    assert!(!report.sqlite_committed);
    assert_eq!(report.failures.len(), 1);
    assert_eq!(report.failures[0].stage, "load account");
    assert_eq!(report.failures[0].code, "STORAGE_FAILED");
}

#[test]
fn a_status_read_failure_keeps_the_report_of_committed_changes() {
    let pages = ["next-1", "next-2", "next-3"]
        .map(|token| {
            let event = [plain(token, "Lunch")];
            ("syncToken=", page(&event, None, Some(token)))
        })
        .to_vec();

    let report = run_with_trigger(
        "CREATE TRIGGER unreadable AFTER UPDATE OF sync_token ON calendar_sync_state
         BEGIN
             UPDATE calendar_sync_state SET last_error_code = CAST(x'ff' AS TEXT)
             WHERE calendar_id = NEW.calendar_id;
         END;",
        pages,
    );

    assert!(report.changed && report.sqlite_committed);
    assert_eq!(report.inserted, 3);
    assert!(
        report
            .failures
            .iter()
            .all(|failure| failure.stage == "read status")
    );
    assert_eq!(report.failures.len(), 3);
}

#[test]
fn failing_to_save_an_error_status_keeps_the_original_error() {
    let pages = vec![("syncToken=", "not json".to_owned()); 3];

    let report = run_with_trigger(
        "CREATE TRIGGER unsaved BEFORE UPDATE OF failure_count ON calendar_sync_state
         BEGIN SELECT RAISE(ABORT, 'no'); END;",
        pages,
    );

    assert_eq!(report.outcome, SyncOutcome::Failed);
    assert_eq!(report.failures.len(), 3);
    assert!(report.failures.iter().all(|failure| {
        failure.stage == "synchronize calendar" && failure.code != "STORAGE_FAILED"
    }));
}
