use super::super::mapping;
use super::OutlookProvider;
use crate::calendars::model::AccessLevel;
use crate::providers::{AccessRule, ProviderCalendar, ProviderCredential, ProviderError};

impl OutlookProvider {
    pub(super) fn calendars(
        &self,
        credential: &mut ProviderCredential,
    ) -> Result<Vec<ProviderCalendar>, ProviderError> {
        let url = self.api.url(&["me", "calendars"], &[])?;
        let (found, _) = self.collect(credential, url)?;
        found
            .iter()
            .map(|calendar| {
                let editable = calendar["canEdit"].as_bool().unwrap_or(false);
                let shared = !calendar["canShare"].as_bool().unwrap_or(true);
                Ok(ProviderCalendar {
                    provider_calendar_id: mapping::id(calendar)?.to_owned(),
                    name: mapping::text(calendar, "name")
                        .map(str::trim)
                        .filter(|name| !name.is_empty())
                        .unwrap_or("Calendar")
                        .chars()
                        .take(200)
                        .collect(),
                    access_level: match (editable, shared) {
                        (false, _) => AccessLevel::Reader,
                        (true, true) => AccessLevel::Writer,
                        (true, false) => AccessLevel::Owner,
                    },
                    color: mapping::text(calendar, "hexColor").map(str::to_owned),
                    rename_scope: None,
                })
            })
            .collect()
    }

    pub(super) fn access_rules(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
    ) -> Result<Vec<AccessRule>, ProviderError> {
        let url = self.api.url(
            &["me", "calendars", calendar_id, "calendarPermissions"],
            &[],
        )?;
        let (found, _) = self.collect(credential, url)?;
        found
            .iter()
            .filter(|rule| rule["role"] != "none")
            .map(|rule| {
                let address = mapping::text(&rule["emailAddress"], "address")
                    .or_else(|| mapping::text(&rule["emailAddress"], "name"));
                Ok(AccessRule {
                    id: mapping::id(rule)?.to_owned(),
                    kind: "user".to_owned(),
                    address: address.map(str::to_owned),
                    role: match rule["role"].as_str() {
                        Some("freeBusyRead") => "freeBusyReader",
                        Some("limitedRead" | "read") => "reader",
                        Some("write") => "writer",
                        Some(
                            "delegateWithoutPrivateEventAccess" | "delegateWithPrivateEventAccess",
                        ) => "owner",
                        _ => "custom",
                    }
                    .to_owned(),
                    editable: false,
                })
            })
            .collect()
    }
}
