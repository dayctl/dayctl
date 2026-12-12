use std::collections::BTreeSet;

use super::Schema;

const MAX_REPORTED_DIFFERENCES: usize = 8;

/// Comparable form of a stored definition: layout and comments are dropped and
/// bare words are case-folded, while quoted text keeps its exact content.
pub(in crate::database) fn tokens(sql: &str) -> Vec<String> {
    let mut found = Vec::new();
    let mut rest = sql.chars().peekable();
    while let Some(first) = rest.next() {
        match first {
            '\'' | '"' | '`' | '[' => {
                let close = if first == '[' { ']' } else { first };
                let mut text = String::new();
                while let Some(next) = rest.next() {
                    if next == close && rest.next_if_eq(&close).is_none() {
                        break;
                    }
                    text.push(next);
                }
                found.push(if first == '\'' {
                    format!("'{text}'")
                } else {
                    text
                });
            }
            '-' if rest.next_if_eq(&'-').is_some() => {
                while rest.next().is_some_and(|c| c != '\n') {}
            }
            '/' if rest.next_if_eq(&'*').is_some() => {
                while let Some(next) = rest.next() {
                    if next == '*' && rest.next_if_eq(&'/').is_some() {
                        break;
                    }
                }
            }
            c if c.is_alphanumeric() || c == '_' => {
                let mut word = c.to_lowercase().to_string();
                while let Some(next) = rest.next_if(|c| c.is_alphanumeric() || *c == '_') {
                    word.extend(next.to_lowercase());
                }
                found.push(word);
            }
            c if c.is_whitespace() => {}
            c => found.push(c.to_string()),
        }
    }
    found
}

pub(super) fn differences(actual: &Schema, expected: &Schema) -> Vec<String> {
    let mut found = Vec::new();
    for (name, table) in &expected.tables {
        let Some(present) = actual.tables.get(name) else {
            found.push(format!("table {name} is missing"));
            continue;
        };
        let present_columns: BTreeSet<_> = present.columns.iter().map(|c| &c.name).collect();
        let expected_columns: BTreeSet<_> = table.columns.iter().map(|c| &c.name).collect();
        for column in expected_columns.difference(&present_columns) {
            found.push(format!("column {name}.{column} is missing"));
        }
        for column in present_columns.difference(&expected_columns) {
            found.push(format!("column {name}.{column} is unexpected"));
        }
        if present_columns == expected_columns && present.columns != table.columns {
            found.push(format!("columns of {name} differ"));
        }
        if present.foreign_keys != table.foreign_keys {
            found.push(format!("foreign keys of {name} differ"));
        }
        if present.definition.tokens != table.definition.tokens {
            found.push(format!("definition of {name} differs"));
        }
    }
    found.extend(object_differences(actual, expected));
    for name in expected.indexes.keys() {
        if !actual.indexes.contains_key(name) {
            found.push(format!("index {name} is missing"));
        }
    }
    for name in expected.triggers.keys() {
        if !actual.triggers.contains_key(name) {
            found.push(format!("trigger {name} is missing"));
        }
    }
    found.truncate(MAX_REPORTED_DIFFERENCES);
    found
}

/// Objects that exist but are unknown or altered. Recovery never repairs these.
pub(super) fn object_differences(actual: &Schema, expected: &Schema) -> Vec<String> {
    let mut found = Vec::new();
    for name in actual.tables.keys() {
        if !expected.tables.contains_key(name) {
            found.push(format!("table {name} is unexpected"));
        }
    }
    for name in actual.views.difference(&expected.views) {
        found.push(format!("view {name} is unexpected"));
    }
    for (kind, present, known) in [
        ("index", &actual.indexes, &expected.indexes),
        ("trigger", &actual.triggers, &expected.triggers),
    ] {
        for (name, definition) in present {
            match known.get(name) {
                None => found.push(format!("{kind} {name} is unexpected")),
                Some(wanted) if wanted.tokens != definition.tokens => {
                    found.push(format!("{kind} {name} differs"));
                }
                Some(_) => {}
            }
        }
    }
    found
}
