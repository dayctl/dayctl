use super::super::Format;
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub file: String,
    pub count: usize,
    pub skipped: usize,
    pub unsent: usize,
}

pub fn write(
    directory: &Path,
    name: &str,
    format: Format,
    content: &[u8],
) -> std::io::Result<PathBuf> {
    let safe: String = name
        .chars()
        .map(|character| match character {
            '/' | ':' | '\\' => '-',
            character if character.is_control() => ' ',
            character => character,
        })
        .take(80)
        .collect();
    let safe = safe.trim().trim_start_matches('.');
    let safe = if safe.is_empty() { "Calendar" } else { safe };
    let extension = format.extension();
    let mut index = 0;
    loop {
        let candidate = match index {
            0 => format!("{safe}.{extension}"),
            _ => format!("{safe} {index}.{extension}"),
        };
        let target = directory.join(candidate);
        match std::fs::File::create_new(&target) {
            Ok(mut file) => {
                std::io::Write::write_all(&mut file, content)?;
                return Ok(target);
            }
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => index += 1,
            Err(error) => return Err(error),
        }
    }
}
