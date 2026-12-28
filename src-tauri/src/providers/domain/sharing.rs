use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccessRule {
    pub id: String,
    pub kind: String,
    pub address: Option<String>,
    pub role: String,
    pub editable: bool,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum GrantedRole {
    FreeBusyReader,
    Reader,
    Writer,
    Owner,
}

impl GrantedRole {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::FreeBusyReader => "freeBusyReader",
            Self::Reader => "reader",
            Self::Writer => "writer",
            Self::Owner => "owner",
        }
    }
}

#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum AccessChange {
    Invite {
        address: String,
        role: GrantedRole,
        notify: bool,
    },
    Update {
        id: String,
        role: GrantedRole,
        notify: bool,
    },
    Remove {
        id: String,
    },
}
