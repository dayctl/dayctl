pub mod document;
pub mod path;

use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use serde::{Deserialize, Serialize};
use serde_json::Value as JsonValue;

use document::ConfigurationFault;

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigurationError {
    pub code: String,
    pub message: String,
}

impl From<ConfigurationFault> for ConfigurationError {
    fn from(fault: ConfigurationFault) -> Self {
        Self::from(&fault)
    }
}

impl From<&ConfigurationFault> for ConfigurationError {
    fn from(fault: &ConfigurationFault) -> Self {
        match fault {
            ConfigurationFault::TooLarge(size) => ConfigurationError {
                code: "CONFIG_TOO_LARGE".to_owned(),
                message: format!(
                    "The configuration file is {size} bytes, over the {} byte limit.",
                    document::MAX_CONFIGURATION_BYTES
                ),
            },
            ConfigurationFault::Syntax(message) => ConfigurationError {
                code: "CONFIG_INVALID".to_owned(),
                message: message.clone(),
            },
            ConfigurationFault::NotATable(key) => ConfigurationError {
                code: "CONFIG_NOT_A_TABLE".to_owned(),
                message: format!(
                    "\"{key}\" must be a table, so settings inside it cannot be saved."
                ),
            },
            ConfigurationFault::Unreadable(message) => ConfigurationError {
                code: "CONFIG_UNREADABLE".to_owned(),
                message: message.clone(),
            },
            ConfigurationFault::Unwritable(message) => ConfigurationError {
                code: "CONFIG_UNWRITABLE".to_owned(),
                message: message.clone(),
            },
        }
    }
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigurationSnapshot {
    pub file: String,
    pub text: Option<String>,
    pub data: Option<JsonValue>,
    pub error: Option<ConfigurationError>,
    pub recovered: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigurationUpdate {
    pub path: Vec<String>,
    pub value: JsonValue,
}

pub struct ConfigurationStore {
    file: PathBuf,
    access: Mutex<()>,
}

impl ConfigurationStore {
    pub fn new(file: PathBuf) -> Self {
        Self {
            file,
            access: Mutex::new(()),
        }
    }

    pub fn file(&self) -> &Path {
        &self.file
    }

    fn lock(&self) -> MutexGuard<'_, ()> {
        self.access.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn last_valid(&self) -> PathBuf {
        self.file.with_file_name(path::LAST_VALID_FILE_NAME)
    }

    fn previous(&self) -> PathBuf {
        self.file.with_file_name(path::PREVIOUS_FILE_NAME)
    }

    pub fn read(&self) -> ConfigurationSnapshot {
        let _guard = self.lock();

        self.snapshot()
    }

    fn snapshot(&self) -> ConfigurationSnapshot {
        let mut snapshot = ConfigurationSnapshot {
            file: self.file.to_string_lossy().into_owned(),
            text: None,
            data: None,
            error: None,
            recovered: false,
        };
        let parsed = document::read_document(&self.file).and_then(|text| {
            text.map(|text| document::parse(&text).map(|data| (text, data)))
                .transpose()
        });

        match parsed {
            Ok(None) => {}
            Ok(Some((text, data))) => {
                self.remember_valid(&text);
                snapshot.text = Some(text);
                snapshot.data = Some(data);
            }
            Err(fault) => {
                snapshot.error = Some(ConfigurationError::from(&fault));

                if let Ok(Some(text)) = document::read_document(&self.last_valid())
                    && let Ok(data) = document::parse(&text)
                {
                    snapshot.text = Some(text);
                    snapshot.data = Some(data);
                    snapshot.recovered = true;
                }
            }
        }

        snapshot
    }

    fn remember_valid(&self, text: &str) {
        let backup = self.last_valid();

        if document::read_document(&backup).ok().flatten().as_deref() != Some(text) {
            let _ = document::write_atomically(&backup, text);
        }
    }

    pub fn update(
        &self,
        updates: &[ConfigurationUpdate],
    ) -> Result<ConfigurationSnapshot, ConfigurationError> {
        let _guard = self.lock();
        let updates = updates
            .iter()
            .map(|update| (update.path.clone(), update.value.clone()))
            .collect::<Vec<_>>();

        loop {
            let current = document::read_document(&self.file)?;
            let next = document::apply(
                current.as_deref().unwrap_or(document::EMPTY_CONFIGURATION),
                &updates,
            )?;

            document::parse(&next)?;

            if document::read_document(&self.file)? == current {
                document::write_atomically(&self.file, &next)?;
                return Ok(self.snapshot());
            }
        }
    }

    pub fn replace(&self, text: Option<&str>) -> Result<ConfigurationSnapshot, ConfigurationError> {
        let _guard = self.lock();
        let text = text.unwrap_or(document::EMPTY_CONFIGURATION);

        document::parse(text)?;

        match std::fs::copy(&self.file, self.previous()) {
            Ok(_) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => {
                return Err(ConfigurationFault::Unwritable(error.to_string()).into());
            }
        }

        document::write_atomically(&self.file, text)?;

        Ok(self.snapshot())
    }

    pub fn export_to(&self, directory: &Path) -> std::io::Result<PathBuf> {
        let _guard = self.lock();
        let mut source = std::fs::File::open(&self.file)?;

        for index in 0.. {
            let name = match index {
                0 => path::CONFIG_FILE_NAME.to_owned(),
                _ => format!("dayctl {index}.toml"),
            };
            let target = directory.join(name);

            match std::fs::File::create_new(&target) {
                Ok(mut copy) => {
                    std::io::copy(&mut source, &mut copy)?;
                    return Ok(target);
                }
                Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}
                Err(error) => return Err(error),
            }
        }

        unreachable!("the loop returns once a free name is found")
    }

    pub fn ensure_file(&self) -> Result<(), ConfigurationError> {
        let _guard = self.lock();

        if document::read_document(&self.file)?.is_none() {
            document::write_atomically(&self.file, document::EMPTY_CONFIGURATION)?;
        }

        Ok(())
    }
}

#[cfg(test)]
#[path = "store_tests.rs"]
mod tests;
