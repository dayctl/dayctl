use std::io::Read;
use std::process::{Command, Stdio};
use std::sync::atomic::AtomicBool;
use std::time::Duration;

use oauth2::basic::BasicClient;
use oauth2::reqwest::blocking::ClientBuilder as OAuthHttpClientBuilder;
use oauth2::{
    AuthType, AuthUrl, AuthorizationCode, ClientId, CsrfToken, PkceCodeChallenge, RedirectUrl,
    Scope, TokenResponse, TokenUrl,
};
use serde::Deserialize;
use tiny_http::Server;

use super::callback::{CALLBACK_PATH, wait_for_callback};
use super::credentials::{CredentialStore, MacKeychain};
use crate::providers::{ProviderCredentialIdentity, ProviderError, ProviderErrorKind, SyncReason};

const AUTH_URL: &str = "https://login.microsoftonline.com/common/oauth2/v2.0/authorize";
pub(super) const TOKEN_URL: &str = "https://login.microsoftonline.com/common/oauth2/v2.0/token";
const PROFILE_URL: &str =
    "https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName";
const MAX_RESPONSE_BYTES: u64 = 65_536;
const CALENDAR_SCOPE: &str = "Calendars.Read";
const SCOPES: [&str; 3] = ["offline_access", "User.Read", CALENDAR_SCOPE];

pub(crate) struct MicrosoftIdentity {
    pub subject: String,
    pub email: String,
    pub name: Option<String>,
    pub access_token: String,
    pub refresh_token: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Profile {
    id: String,
    display_name: Option<String>,
    mail: Option<String>,
    user_principal_name: Option<String>,
}

pub(crate) fn client_id() -> Option<&'static str> {
    option_env!("MICROSOFT_OAUTH_CLIENT_ID")
        .map(str::trim)
        .filter(|value| !value.is_empty())
}

fn grants_calendars(granted: &[Scope]) -> bool {
    granted.iter().any(|scope| {
        scope
            .rsplit('/')
            .next()
            .is_some_and(|name| name.eq_ignore_ascii_case(CALENDAR_SCOPE))
    })
}

fn refusal(code: &str) -> &'static str {
    match code {
        "invalid_client" | "unauthorized_client" | "invalid_request" => {
            "Microsoft rejected the app registration of this build. Check MICROSOFT_OAUTH_CLIENT_ID, then rebuild."
        }
        "consent_required" | "interaction_required" => {
            "Your organization must approve dayctl before you can connect this account."
        }
        _ => "Microsoft did not accept the sign-in. Try again.",
    }
}

pub(crate) fn authorize(
    cancelled: &AtomicBool,
    expected_subject: Option<&str>,
) -> Result<MicrosoftIdentity, &'static str> {
    let client_id = client_id().ok_or("Outlook is not configured in this build.")?;
    let server =
        Server::http("127.0.0.1:0").map_err(|_| "Unable to start the sign-in callback.")?;
    let address = match server.server_addr().to_ip() {
        Some(address) if address.ip().is_loopback() => address,
        _ => return Err("Unable to start the sign-in callback."),
    };
    let redirect = format!("http://localhost:{}{CALLBACK_PATH}", address.port());
    let invalid = "Invalid sign-in configuration.";
    let client = BasicClient::new(ClientId::new(client_id.to_owned()))
        .set_auth_type(AuthType::RequestBody)
        .set_auth_uri(AuthUrl::new(AUTH_URL.to_owned()).map_err(|_| invalid)?)
        .set_token_uri(TokenUrl::new(TOKEN_URL.to_owned()).map_err(|_| invalid)?)
        .set_redirect_uri(RedirectUrl::new(redirect.clone()).map_err(|_| invalid)?);

    let (challenge, verifier) = PkceCodeChallenge::new_random_sha256();
    let (url, state) = client
        .authorize_url(CsrfToken::new_random)
        .set_pkce_challenge(challenge)
        .add_extra_param("prompt", "select_account")
        .add_scopes(SCOPES.map(|scope| Scope::new(scope.to_owned())))
        .url();
    Command::new("/usr/bin/open")
        .arg(url.as_str())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "Unable to open the system browser.")?;
    let code = wait_for_callback(&server, &redirect, state.secret(), cancelled)?;

    let http = OAuthHttpClientBuilder::new()
        .https_only(true)
        .redirect(oauth2::reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|_| "Unable to prepare the sign-in request.")?;
    let token = client
        .exchange_code(AuthorizationCode::new(code))
        .set_pkce_verifier(verifier)
        .request(&http)
        .map_err(|error| match error {
            oauth2::RequestTokenError::ServerResponse(response) => {
                refusal(response.error().as_ref())
            }
            _ => "Microsoft could not be reached. Check your connection and try again.",
        })?;
    if !token
        .scopes()
        .is_some_and(|scopes| grants_calendars(scopes))
    {
        return Err("Microsoft did not grant access to your calendars.");
    }
    let refresh_token = token
        .refresh_token()
        .ok_or("Microsoft did not allow dayctl to stay signed in. Try again.")?
        .secret()
        .clone();
    let access_token = token.access_token().secret().clone();
    let profile = profile(&access_token)?;
    let email = profile
        .mail
        .or(profile.user_principal_name)
        .filter(|email| !email.is_empty())
        .ok_or("The Microsoft account has no address.")?;
    if profile.id.is_empty() {
        return Err("The Microsoft account could not be identified.");
    }
    if expected_subject.is_some_and(|expected| expected != profile.id) {
        return Err(
            "You signed in with a different Microsoft account. Choose the account you are reconnecting.",
        );
    }
    Ok(MicrosoftIdentity {
        subject: profile.id,
        email,
        name: profile.display_name.filter(|name| !name.is_empty()),
        access_token,
        refresh_token,
    })
}

fn profile(access_token: &str) -> Result<Profile, &'static str> {
    let failed = "The Microsoft account could not be verified.";
    let response = reqwest::blocking::Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|_| failed)?
        .get(PROFILE_URL)
        .bearer_auth(access_token)
        .send()
        .and_then(reqwest::blocking::Response::error_for_status)
        .map_err(|_| failed)?;
    let mut body = Vec::new();
    response
        .take(MAX_RESPONSE_BYTES)
        .read_to_end(&mut body)
        .map_err(|_| failed)?;
    serde_json::from_slice(&body).map_err(|_| failed)
}

pub(crate) fn save(identity: &ProviderCredentialIdentity, token: &str) -> Result<(), &'static str> {
    MacKeychain
        .save_for(identity, token)
        .map_err(|_| "The sign-in could not be saved in macOS Keychain.")
}

pub(crate) fn forget(identity: &ProviderCredentialIdentity) -> Result<(), ProviderError> {
    MacKeychain.remove_for(identity).map_err(|_| {
        ProviderError::new(
            ProviderErrorKind::Unavailable,
            SyncReason::CredentialRemovalFailed,
        )
    })
}

#[cfg(test)]
mod tests;
