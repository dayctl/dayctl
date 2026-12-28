use serde::{Deserialize, Serialize};

use crate::providers::ProviderId;

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum CalendarSource {
    Local,
    #[serde(untagged)]
    Provider(ProviderId),
}

impl CalendarSource {
    pub fn from_db(value: &str) -> Option<Self> {
        match value {
            "local" => Some(Self::Local),
            provider => provider.parse().ok().map(Self::Provider),
        }
    }

    pub fn can_move_events(&self) -> bool {
        match self {
            Self::Local => true,
            Self::Provider(provider) => provider.capabilities().move_events,
        }
    }

    pub fn can_rename(&self) -> bool {
        match self {
            Self::Local => true,
            Self::Provider(provider) => provider.capabilities().rename_calendars,
        }
    }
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

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum RenameScope {
    Shared,
    Personal,
}

impl RenameScope {
    pub fn as_db(self) -> &'static str {
        match self {
            Self::Shared => "shared",
            Self::Personal => "personal",
        }
    }

    pub fn from_db(value: &str) -> Option<Self> {
        match value {
            "shared" => Some(Self::Shared),
            "personal" => Some(Self::Personal),
            _ => None,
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
    pub rename_scope: Option<RenameScope>,
    pub rename_pending: bool,
    pub rename_failed: bool,
    pub can_move_events: bool,
    pub group_id: Option<String>,
    pub group_visible: bool,
    pub access_lost: bool,
}

#[derive(Clone, Debug)]
pub struct ExternalCalendar {
    pub provider_calendar_id: String,
    pub name: String,
    pub access_level: AccessLevel,
    pub color: Option<String>,
    pub rename_scope: Option<RenameScope>,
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
