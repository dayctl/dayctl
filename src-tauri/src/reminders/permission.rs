use serde::Serialize;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[repr(u8)]
pub enum Permission {
    Unsupported,
    NotDetermined,
    Denied,
    Authorized,
}

impl From<u8> for Permission {
    fn from(value: u8) -> Self {
        match value {
            1 => Self::NotDetermined,
            2 => Self::Denied,
            3 => Self::Authorized,
            _ => Self::Unsupported,
        }
    }
}
