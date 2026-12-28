use super::document;
use super::document::ConfigurationFault;
use serde::{Deserialize, Serialize};
use serde_json::Value as JsonValue;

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
