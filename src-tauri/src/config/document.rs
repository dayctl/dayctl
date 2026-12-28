mod values;
use values::apply_update;

use std::fs;
use std::io::Write;
use std::path::Path;

use serde_json::Value as JsonValue;
use toml_edit::DocumentMut;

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
