use super::super::discover;
use super::super::discovery::{DiscoveryError, scheduling_addresses};
use super::super::xml::Login;
use super::CalDavProvider;
use crate::providers::{
    ProviderAccountIdentity, ProviderCalendar, ProviderCredential, ProviderError,
};

impl CalDavProvider {
    pub(super) fn open_account(
        &self,
        account: &ProviderAccountIdentity,
        supplied: Option<&str>,
    ) -> Result<ProviderCredential, ProviderError> {
        let password = match supplied {
            Some(password) => password.to_owned(),
            #[cfg(target_os = "macos")]
            None => crate::accounts::caldav::password(account)?,
            #[cfg(not(target_os = "macos"))]
            None => {
                return Err(ProviderError::new(
                    ProviderErrorKind::Unavailable,
                    SyncReason::Unavailable,
                ));
            }
        };

        Ok(
            ProviderCredential::new(&account.account_id, &account.subject, password)
                .with_server(account.authority.as_deref().unwrap_or_default()),
        )
    }

    pub(super) fn calendars(
        &self,
        credential: &mut ProviderCredential,
    ) -> Result<Vec<ProviderCalendar>, ProviderError> {
        #[cfg(test)]
        if !self.rediscover {
            return Ok(Vec::new());
        }

        let transport = self.transport(credential)?;

        discover(&transport, credential.subject(), credential.secret())
            .map_err(DiscoveryError::into_provider)
    }

    pub(super) fn own_addresses(
        &self,
        credential: &mut ProviderCredential,
    ) -> Result<Option<Vec<String>>, ProviderError> {
        #[cfg(test)]
        if !self.scheduling {
            return Ok(None);
        }

        let transport = self.transport(credential)?;

        scheduling_addresses(&Login {
            transport: &transport,
            username: credential.subject(),
            password: credential.secret(),
        })
        .map(Some)
    }

    pub(super) fn close_account(
        &self,
        identity: &ProviderAccountIdentity,
    ) -> Result<bool, ProviderError> {
        #[cfg(target_os = "macos")]
        {
            let started = std::time::Instant::now();
            let result = crate::accounts::caldav::forget(identity);
            crate::accounts::disconnect_diagnostics::stage(
                "keychain_removal",
                started,
                if result.is_ok() { "ok" } else { "failed" },
            );
            result?;
        }
        #[cfg(not(target_os = "macos"))]
        let _ = identity;

        Ok(true)
    }
}
