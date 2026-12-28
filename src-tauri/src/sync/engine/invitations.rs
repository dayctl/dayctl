use super::super::repository::{self, EventChanges, SyncTarget};
use super::{SyncEngine, provider_error};
use crate::database::{Error, Result};
use crate::events::invitations::{self, unchanged};
use crate::providers::{
    AccessChange, AccessRule, CalendarProvider, ProviderCredential, ProviderErrorKind,
};

impl SyncEngine {
    pub(super) fn send_responses(
        &self,
        provider: &dyn CalendarProvider,
        credential: &mut ProviderCredential,
        target: &SyncTarget,
        changes: &mut EventChanges,
    ) -> Result<()> {
        if !matches!(target.access_level.as_str(), "owner" | "writer") {
            return Ok(());
        }
        let pending = self
            .database
            .with(|connection| invitations::pending(connection, &target.calendar_id))?;
        let mut sent = false;
        for response in pending {
            let settle = |status: Option<&str>| {
                self.database
                    .with(|connection| invitations::settle(connection, &response.event_id, status))
            };
            if !unchanged(&response.base, &response.current) {
                settle(Some("outdated"))?;
                changes.updated += 1;
                continue;
            }
            let remote = provider
                .inspect_event(
                    credential,
                    &target.provider_calendar_id,
                    &response.provider_event_id,
                )
                .map_err(provider_error)?
                .filter(|remote| {
                    !remote.deleted
                        && (response.whole_series
                            || remote
                                .event
                                .as_ref()
                                .is_some_and(|content| response.matches(content)))
                });
            let Some(remote) = remote else {
                settle(Some("outdated"))?;
                changes.updated += 1;
                continue;
            };
            match provider.respond(
                credential,
                &target.provider_calendar_id,
                &remote,
                &response.reply,
            ) {
                Ok(()) => {
                    settle(None)?;
                    sent = true;
                }
                Err(error) if error.kind == ProviderErrorKind::Conflict => {}
                Err(error)
                    if matches!(
                        error.kind,
                        ProviderErrorKind::Permission
                            | ProviderErrorKind::Rejected
                            | ProviderErrorKind::MissingResource
                            | ProviderErrorKind::Unavailable
                    ) =>
                {
                    settle(Some("failed"))?;
                    changes.updated += 1;
                }
                Err(error) => return Err(provider_error(error)),
            }
        }
        if !sent {
            return Ok(());
        }
        let refreshed = self
            .database
            .with(|connection| repository::targets(connection, &target.account_id))?
            .into_iter()
            .find(|found| found.calendar_id == target.calendar_id)
            .ok_or(Error::NotFound)?;
        self.sync_calendar(provider, credential, &refreshed, changes)
    }

    pub fn calendar_access(
        &self,
        calendar_id: &str,
        change: Option<&AccessChange>,
    ) -> Result<Vec<AccessRule>> {
        self.calendar_access_with(calendar_id, change, None)
    }

    pub(super) fn calendar_access_with(
        &self,
        calendar_id: &str,
        change: Option<&AccessChange>,
        supplied: Option<&str>,
    ) -> Result<Vec<AccessRule>> {
        if let Some(AccessChange::Invite { address, .. }) = change
            && !is_address(address)
        {
            return Err(Error::Invalid("Enter an email address."));
        }
        let (account_id, remote_id, owned, email): (String, String, bool, String) =
            self.database.with(|connection| {
                connection
                    .query_row(
                        "SELECT a.id, c.provider_calendar_id, c.access_level = 'owner', a.email
                         FROM calendars c JOIN accounts a ON a.id = c.account_id
                         WHERE c.id = ?1 AND c.sync_enabled = 1",
                        [calendar_id],
                        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
                    )
                    .map_err(|_| Error::NotFound)
            })?;
        let identity = self
            .database
            .with(|connection| repository::account_identity(connection, &account_id))?;
        let provider = self.providers.resolve(&identity).map_err(provider_error)?;
        let allowed = provider.capabilities();
        let manages = allowed.manage_access
            && self.database.with(|connection| {
                crate::accounts::repository::manages_calendars(connection, &account_id)
            })?;
        if !owned || !allowed.list_access || (allowed.manage_access && !manages) {
            return Err(Error::Invalid(
                "Sharing cannot be changed for this calendar.",
            ));
        }
        let mut credential = provider
            .authenticate(&identity, supplied)
            .map_err(provider_error)?;
        let list = |credential: &mut ProviderCredential| -> Result<Vec<AccessRule>> {
            let mut rules = provider
                .list_access(credential, &remote_id)
                .map_err(provider_error)?;
            for rule in &mut rules {
                rule.editable &= manages
                    && !rule
                        .address
                        .as_ref()
                        .is_some_and(|address| address.eq_ignore_ascii_case(&email));
            }
            Ok(rules)
        };
        let Some(change) = change else {
            return list(&mut credential);
        };
        if !manages {
            return Err(Error::Invalid(
                "Sharing cannot be changed for this calendar.",
            ));
        }
        if let AccessChange::Update { id, .. } | AccessChange::Remove { id } = change
            && !list(&mut credential)?
                .iter()
                .any(|rule| rule.id == *id && rule.editable)
        {
            return Err(Error::Invalid("This access cannot be changed in dayctl."));
        }
        provider
            .change_access(&mut credential, &remote_id, change)
            .map_err(provider_error)?;
        list(&mut credential)
    }
}

fn is_address(value: &str) -> bool {
    value.len() <= 254
        && !value.contains(|character: char| character.is_whitespace() || character.is_control())
        && value.split_once('@').is_some_and(|(local, domain)| {
            !local.is_empty() && domain.contains('.') && !domain.contains('@')
        })
}
