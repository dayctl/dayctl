use rusqlite::Error as SqliteError;

pub fn log_sqlite_failure(stage: &str, migration: Option<u32>, error: &SqliteError) {
    let (category, extended_code) = match error {
        SqliteError::SqliteFailure(failure, _) => {
            (format!("{:?}", failure.code), Some(failure.extended_code))
        }
        _ => ("non-sqlite".to_owned(), None),
    };
    eprintln!(
        "[yellowey] database initialization failed: stage={stage}, migration={migration:?}, sqlite_category={category}, sqlite_extended_code={extended_code:?}"
    );
}

pub fn log_io_failure(stage: &str, error: &std::io::Error) {
    eprintln!(
        "[yellowey] database initialization failed: stage={stage}, io_kind={:?}",
        error.kind()
    );
}

pub fn log_schema_differences(differences: &[String]) {
    eprintln!(
        "[yellowey] database schema incompatible: {}",
        differences.join("; ")
    );
}
