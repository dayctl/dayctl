use serde_json::Value;

use super::GoogleProvider;
use crate::providers::{
    AccessChange, AccessRule, InvitationReply, ProviderCredential, ProviderError,
    ProviderErrorKind, ProviderEvent, SyncReason,
};

const MAX_ACCESS_PAGES: usize = 40;

impl GoogleProvider {
    pub(super) fn respond_to_invitation(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        invitation: &ProviderEvent,
        reply: &InvitationReply,
    ) -> Result<(), ProviderError> {
        let payload: Value = serde_json::from_str(&invitation.provider_payload)
            .map_err(|_| ProviderError::malformed(SyncReason::InvalidJson))?;
        let rejected =
            ProviderError::new(ProviderErrorKind::Rejected, SyncReason::UnsupportedResource);
        let mut attendee = payload["attendees"]
            .as_array()
            .and_then(|all| all.iter().find(|attendee| attendee["self"] == true))
            .cloned()
            .ok_or(rejected)?;
        attendee["responseStatus"] = reply.response.as_str().into();
        let etag = invitation.etag.as_deref().ok_or(rejected)?;
        self.request(credential, |token| {
            self.api.respond(
                token,
                calendar_id,
                &invitation.provider_event_id,
                etag,
                &attendee,
                reply.notify,
            )
        })
    }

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
