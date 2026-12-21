use std::time::{Duration, Instant};

use reqwest::StatusCode;

use super::super::credentials::{CredentialError, CredentialStore, MacKeychain, may_revoke_grants};
use super::refresh_credential_identity;

const REVOKE_URL: &str = "https://oauth2.googleapis.com/revoke";

pub fn remove_refresh_token(subject: &str) -> Result<(), &'static str> {
    MacKeychain
        .remove_for(&refresh_credential_identity(subject))
        .map_err(|_| "Unable to remove Google credential from macOS Keychain.")
}

pub fn revoke_refresh_token(subject: &str) -> Result<bool, &'static str> {
    if !may_revoke_grants() {
        return Ok(false);
    }
    let started = Instant::now();
    let token = match MacKeychain.get_for(&refresh_credential_identity(subject)) {
        Ok(token) => {
            crate::accounts::disconnect_diagnostics::stage("keychain_lookup", started, "ok");
            token
        }
        Err(CredentialError::Missing) => {
            crate::accounts::disconnect_diagnostics::stage("keychain_lookup", started, "missing");
            return Ok(false);
        }
        Err(_) => {
            crate::accounts::disconnect_diagnostics::stage("keychain_lookup", started, "failed");
            return Err("Unable to read Google credential from macOS Keychain.");
        }
    };
    let started = Instant::now();
    let http = reqwest::blocking::Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|_| {
            crate::accounts::disconnect_diagnostics::stage("oauth_revocation", started, "failed");
            "Unable to prepare Google revocation request."
        })?;
    let body = oauth2::url::form_urlencoded::Serializer::new(String::new())
        .append_pair("token", &token)
        .finish();
    let response = match http
        .post(REVOKE_URL)
        .header(
            reqwest::header::CONTENT_TYPE,
            "application/x-www-form-urlencoded",
        )
        .body(body)
        .send()
    {
        Ok(response) => response,
        Err(_) => {
            crate::accounts::disconnect_diagnostics::stage(
                "oauth_revocation",
                started,
                "uncertain",
            );
            return Ok(false);
        }
    };
    let confirmed = revocation_confirmed(response.status());
    crate::accounts::disconnect_diagnostics::stage(
        "oauth_revocation",
        started,
        if confirmed { "confirmed" } else { "rejected" },
    );
    Ok(confirmed)
}

pub(super) fn revocation_confirmed(status: StatusCode) -> bool {
    status == StatusCode::OK
}

#[cfg(test)]
#[path = "disconnect_tests.rs"]
mod tests;
