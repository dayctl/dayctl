use super::schema;
use crate::database::schema::{tokens, validate};
use crate::database::{Error, migrations};

#[test]
fn layout_comments_and_identifier_quoting_do_not_matter() {
    assert_eq!(
        tokens("CREATE TABLE \"accounts\"(\n  id TEXT, -- key\n  b [text] /* x */\n)"),
        tokens("create table accounts ( id text, b text )"),
    );
}

#[test]
fn quoted_text_keeps_its_meaning() {
    for (left, right) in [
        ("x = 'google'", "x = 'Google'"),
        ("x = 'a  b'", "x = 'a b'"),
        ("x = 'a''b'", "x = 'a' 'b'"),
        ("x = '--y'", "x = ''"),
        ("x = 'y'", "x = y"),
        ("\"a b\" TEXT", "a b TEXT"),
    ] {
        assert_ne!(tokens(left), tokens(right), "{left} / {right}");
    }
}

#[test]
fn changes_to_a_current_database_are_detected() {
    for change in [
        "UPDATE sqlite_schema SET sql = replace(sql, '''google''', '''Google''') WHERE name = 'accounts'",
        "UPDATE sqlite_schema SET sql = replace(sql, 'provider_authority, provider_subject', 'provider_subject') WHERE name = 'accounts'",
        "CREATE TRIGGER surprise AFTER INSERT ON events BEGIN SELECT 1; END",
        "CREATE TABLE surprise (value TEXT)",
        "CREATE VIEW surprise AS SELECT 1",
        "CREATE INDEX surprise ON events (title)",
        "ALTER TABLE events ADD COLUMN surprise TEXT",
    ] {
        let database = schema(migrations::MIGRATIONS.len());
        database
            .raw()
            .execute_batch(&format!("PRAGMA writable_schema = ON; {change};"))
            .unwrap();

        let result = validate(&database.raw());

        assert!(matches!(result, Err(Error::IncompatibleSchema)), "{change}");
    }
}

#[test]
fn a_reformatted_definition_still_validates() {
    let database = schema(migrations::MIGRATIONS.len());
    database
        .raw()
        .execute_batch(
            "PRAGMA writable_schema = ON;
             UPDATE sqlite_schema SET sql = replace(sql, 'CREATE TABLE accounts (', 'CREATE TABLE \"accounts\"  (')
             WHERE name = 'accounts';",
        )
        .unwrap();

    validate(&database.raw()).unwrap();
}
