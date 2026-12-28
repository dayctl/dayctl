use super::capabilities::ProviderCapabilities;
use serde::{Deserialize, Serialize};
use std::fmt;
use std::str::FromStr;

#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ProviderId {
    Google,
    Caldav,
    Outlook,
    Ics,
}

impl ProviderId {
    pub const ALL: [Self; 4] = [Self::Google, Self::Caldav, Self::Outlook, Self::Ics];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Google => "google",
            Self::Caldav => "caldav",
            Self::Outlook => "outlook",
            Self::Ics => "ics",
        }
    }

    pub const fn label(self) -> &'static str {
        match self {
            Self::Google => "Google Calendar",
            Self::Caldav => "CalDAV",
            Self::Outlook => "Outlook",
            Self::Ics => "Calendar subscriptions",
        }
    }

    pub fn capabilities(self) -> ProviderCapabilities {
        let conditional = ProviderCapabilities {
            calendar_discovery: true,
            incremental_sync: true,
            conditional_updates: true,
            conditional_deletes: true,
            idempotent_creation: true,
            ..ProviderCapabilities::default()
        };
        match self {
            Self::Google => ProviderCapabilities {
                move_events: true,
                respond_to_invitations: true,
                list_access: true,
                manage_access: true,
                ..conditional
            },
            Self::Caldav => ProviderCapabilities {
                rename_calendars: true,
                respond_to_invitations: true,
                ..conditional
            },
            Self::Ics => ProviderCapabilities {
                incremental_sync: true,
                rename_calendars: true,
                ..ProviderCapabilities::default()
            },
            Self::Outlook => ProviderCapabilities {
                calendar_discovery: true,
                incremental_sync: true,
                idempotent_creation: true,
                list_access: true,
                ..ProviderCapabilities::default()
            },
        }
    }

    pub const fn shares_resources(self) -> bool {
        match self {
            Self::Caldav | Self::Ics => true,
            Self::Google | Self::Outlook => false,
        }
    }

    pub const fn versions_each_event(self) -> bool {
        matches!(self, Self::Google)
    }

    pub const fn merges_edits(self) -> bool {
        match self {
            Self::Google => true,
            Self::Caldav | Self::Outlook | Self::Ics => false,
        }
    }
}

impl FromStr for ProviderId {
    type Err = UnknownProvider;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        Self::ALL
            .into_iter()
            .find(|provider| provider.as_str() == value)
            .ok_or(UnknownProvider)
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct UnknownProvider;

impl fmt::Display for UnknownProvider {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("unknown calendar provider")
    }
}

impl std::error::Error for UnknownProvider {}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProviderAccountIdentity {
    pub account_id: String,
    pub provider: ProviderId,
    pub subject: String,
    pub authority: Option<String>,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CredentialPurpose {
    OAuthRefreshToken,
    AppPassword,
    SubscriptionAddress,
}

#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct ProviderCredentialIdentity {
    pub account_id: String,
    pub provider: ProviderId,
    pub authority: Option<String>,
    pub subject: String,
    pub purpose: CredentialPurpose,
}
