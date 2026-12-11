use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum CalendarSource {
    Local,
    Google,
    Caldav,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum AccessLevel {
    Owner,
    Writer,
    Reader,
    FreeBusyReader,
}

impl AccessLevel {
    pub fn from_provider(value: &str) -> Option<Self> {
        match value {
            "owner" => Some(Self::Owner),
            "writer" => Some(Self::Writer),
            "reader" => Some(Self::Reader),
            "freeBusyReader" => Some(Self::FreeBusyReader),
            _ => None,
        }
    }

    pub fn as_db(&self) -> &'static str {
        match self {
            Self::Owner => "owner",
            Self::Writer => "writer",
            Self::Reader => "reader",
            Self::FreeBusyReader => "freeBusyReader",
        }
    }
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Calendar {
    pub id: String,
    pub name: String,
    pub color: String,
    pub source: CalendarSource,
    pub access_level: AccessLevel,
    pub visible: bool,
    pub is_default: bool,
    pub account_id: Option<String>,
    pub account_email: Option<String>,
}

#[derive(Clone, Debug)]
pub struct ExternalCalendar {
    pub provider_calendar_id: String,
    pub name: String,
    pub access_level: AccessLevel,
    pub color: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NewLocalCalendar {
    pub name: String,
    pub color: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CalendarUpdate {
    pub id: String,
    pub name: Option<String>,
    pub color: Option<String>,
    pub visible: Option<bool>,
    pub is_default: Option<bool>,
}
