use serde_json::Value;

use super::GoogleProvider;
use crate::providers::{AccessChange, AccessRule, ProviderCredential, ProviderError, SyncReason};

const MAX_ACCESS_PAGES: usize = 40;

impl GoogleProvider {
    pub(super) fn access_rules(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
    ) -> Result<Vec<AccessRule>, ProviderError> {
        let mut rules = Vec::new();
        let mut page: Option<String> = None;
        for _ in 0..MAX_ACCESS_PAGES {
            let found = self.request(credential, |token| {
                self.api.list_access(token, calendar_id, page.as_deref())
            })?;
            rules.extend(
                found["items"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|rule| access_rule(rule, calendar_id)),
            );
            page = found["nextPageToken"].as_str().map(str::to_owned);
            if page.is_none() {
                return Ok(rules);
            }
        }
        Err(ProviderError::malformed(SyncReason::PaginationLimit))
    }

    pub(super) fn update_access(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        change: &AccessChange,
    ) -> Result<(), ProviderError> {
        self.request(credential, |token| {
            self.api.change_access(token, calendar_id, change)
        })
    }
}

fn access_rule(rule: &Value, calendar_id: &str) -> Option<AccessRule> {
    let kind = rule["scope"]["type"].as_str()?;
    let address = rule["scope"]["value"].as_str().map(str::to_owned);
    let role = rule["role"].as_str().filter(|role| *role != "none")?;
    let known = ["freeBusyReader", "reader", "writer", "owner"].contains(&role);
    let calendar_itself = address.as_deref() == Some(calendar_id);
    if calendar_itself && calendar_id.ends_with("@group.calendar.google.com") {
        return None;
    }
    Some(AccessRule {
        id: rule["id"].as_str()?.to_owned(),
        kind: if kind == "default" { "everyone" } else { kind }.to_owned(),
        editable: known && !calendar_itself && matches!(kind, "user" | "group" | "domain"),
        address,
        role: role.to_owned(),
    })
}
