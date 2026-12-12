use std::path::PathBuf;
use std::time::Instant;

use super::TempDatabase;
use crate::database::{Database, schema};

const SOURCE: &str = "YELLOWEY_VERIFY_DATABASE";

/// Runs startup migration and validation on a private copy of the named file.
/// The named file is only read.
#[test]
#[ignore = "needs YELLOWEY_VERIFY_DATABASE; see docs/database.md"]
fn verify_database_copy() {
    let source = std::env::var_os(SOURCE)
        .map(PathBuf::from)
        .unwrap_or_else(|| panic!("set {SOURCE} to a database file"));
    let copy = TempDatabase::new();
    std::fs::create_dir_all(&copy.0).unwrap();
    for suffix in ["", "-wal"] {
        let mut name = source.clone().into_os_string();
        name.push(suffix);
        let from = PathBuf::from(name);
        if suffix.is_empty() || from.exists() {
            let mut to = copy.path().into_os_string();
            to.push(suffix);
            std::fs::copy(from, to).unwrap();
        }
    }
    let version = || -> u32 {
        copy.raw()
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .unwrap()
    };
    let before = version();

    let started = Instant::now();
    let result = Database::new(copy.path()).with(|connection| {
        let opened = started.elapsed();
        let revalidating = Instant::now();
        schema::validate(connection)?;
        println!("open, migrate and validate: {opened:?}");
        println!("validate again: {:?}", revalidating.elapsed());
        Ok(())
    });

    println!("schema version: {before} -> {}", version());
    result.expect("the copy was refused; see the schema message above");
}
