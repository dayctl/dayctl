use std::fs;
use std::io::Write;
use std::path::Path;

use serde_json::Value as JsonValue;
use toml_edit::{DocumentMut, InlineTable, Item, Table, TableLike, Value as TomlValue};

pub const MAX_CONFIGURATION_BYTES: u64 = 512 * 1024;

pub const EMPTY_CONFIGURATION: &str = "\
# dayctl configuration
# Only settings that differ from the defaults are listed here.

schema_version = 2
";

#[derive(Debug, PartialEq)]
pub enum ConfigurationFault {
    TooLarge(u64),
    Syntax(String),
    NotATable(String),
    Unreadable(String),
    Unwritable(String),
}

pub fn read_document(path: &Path) -> Result<Option<String>, ConfigurationFault> {
    match fs::metadata(path) {
        Ok(metadata) if metadata.len() > MAX_CONFIGURATION_BYTES => {
            return Err(ConfigurationFault::TooLarge(metadata.len()));
        }
        Ok(_) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(ConfigurationFault::Unreadable(error.to_string())),
    }

    fs::read_to_string(path)
        .map(Some)
        .map_err(|error| ConfigurationFault::Unreadable(error.to_string()))
}

pub fn parse(text: &str) -> Result<JsonValue, ConfigurationFault> {
    toml_edit::de::from_str(text)
        .map_err(|error: toml_edit::de::Error| ConfigurationFault::Syntax(error.to_string()))
}

fn to_toml_value(value: &JsonValue) -> Option<TomlValue> {
    match value {
        JsonValue::Bool(flag) => Some(TomlValue::from(*flag)),
        JsonValue::String(text) => Some(TomlValue::from(text.as_str())),
        JsonValue::Number(number) => number
            .as_i64()
            .map(TomlValue::from)
            .or_else(|| number.as_f64().map(TomlValue::from)),
        JsonValue::Array(items) => {
            let mut array = toml_edit::Array::new();

            for item in items {
                array.push(to_toml_value(item)?);
            }

            Some(TomlValue::Array(array))
        }
        JsonValue::Object(entries) => {
            let mut table = InlineTable::new();

            for (key, entry) in entries {
                table.insert(key, to_toml_value(entry)?);
            }

            Some(TomlValue::InlineTable(table))
        }
        JsonValue::Null => None,
    }
}

fn set_value(table: &mut dyn TableLike, key: &str, mut value: TomlValue) {
    match table.get_mut(key).and_then(Item::as_value_mut) {
        Some(current) => {
            *value.decor_mut() = current.decor().clone();
            *current = value;
        }
        None => {
            table.insert(key, Item::Value(value));
        }
    }
}

fn remove_value(table: &mut dyn TableLike, key: &str) -> Option<String> {
    let comment = table
        .key(key)
        .and_then(|key| key.leaf_decor().prefix()?.as_str())
        .filter(|prefix| prefix.contains('#'))
        .map(str::to_owned);
    let next = table
        .iter()
        .skip_while(|(name, _)| *name != key)
        .nth(1)
        .filter(|(_, item)| item.is_value())
        .map(|(name, _)| name.to_owned());

    table.remove(key);

    let comment = comment?;
    let Some(mut sibling) = next.as_deref().and_then(|name| table.key_mut(name)) else {
        return Some(comment);
    };
    let decor = sibling.leaf_decor_mut();
    let prefix = decor.prefix().and_then(|prefix| prefix.as_str());
    let merged = format!("{comment}{}", prefix.unwrap_or_default());

    decor.set_prefix(merged);
    None
}

fn apply_update(
    document: &mut DocumentMut,
    path: &[String],
    value: &JsonValue,
) -> Result<(), ConfigurationFault> {
    let Some((leaf, parents)) = path.split_last() else {
        return Ok(());
    };
    let mut table: &mut dyn TableLike = document.as_table_mut();

    for (depth, segment) in parents.iter().enumerate() {
        if table.get(segment).is_none() {
            if value.is_null() {
                return Ok(());
            }

            let mut created = Table::new();
            created.set_implicit(true);
            table.insert(segment, Item::Table(created));
        }

        table = table
            .get_mut(segment)
            .and_then(Item::as_table_like_mut)
            .ok_or_else(|| ConfigurationFault::NotATable(path[..=depth].join(".")))?;
    }

    match to_toml_value(value) {
        Some(converted) => set_value(table, leaf, converted),
        None => {
            if let Some(comment) = remove_value(table, leaf) {
                let trailing = document.trailing().as_str().unwrap_or_default();
                let merged = format!("{trailing}{comment}");
                document.set_trailing(merged);
            }
        }
    }

    Ok(())
}

pub fn apply(
    text: &str,
    updates: &[(Vec<String>, JsonValue)],
) -> Result<String, ConfigurationFault> {
    let mut document: DocumentMut = text
        .parse()
        .map_err(|error: toml_edit::TomlError| ConfigurationFault::Syntax(error.to_string()))?;

    for (path, value) in updates {
        apply_update(&mut document, path, value)?;
    }

    Ok(document.to_string())
}

pub fn write_atomically(path: &Path, text: &str) -> Result<(), ConfigurationFault> {
    let unwritable = |error: std::io::Error| ConfigurationFault::Unwritable(error.to_string());
    let target = fs::canonicalize(path).unwrap_or_else(|_| path.to_owned());

    if let Some(directory) = target.parent() {
        fs::create_dir_all(directory).map_err(unwritable)?;
    }

    let temporary = target.with_extension(format!("toml.{}.writing", std::process::id()));
    let written = (|| {
        let mut file = fs::File::create(&temporary)?;

        if let Ok(metadata) = fs::metadata(&target) {
            file.set_permissions(metadata.permissions())?;
        }

        file.write_all(text.as_bytes())?;
        file.sync_all()?;
        fs::rename(&temporary, &target)
    })();

    if written.is_err() {
        let _ = fs::remove_file(&temporary);
    }

    written.map_err(unwritable)
}

#[cfg(test)]
#[path = "document_tests.rs"]
mod tests;
