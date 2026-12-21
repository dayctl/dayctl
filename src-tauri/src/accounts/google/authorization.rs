use std::io::Read;
use std::process::{Command, Stdio};
use std::sync::atomic::AtomicBool;
use std::time::Duration;

use oauth2::basic::BasicClient;
use oauth2::reqwest::blocking::ClientBuilder as OAuthHttpClientBuilder;
use oauth2::{
    AccessToken, AuthType, AuthUrl, AuthorizationCode, ClientId, ClientSecret, CsrfToken,
    PkceCodeChallenge, RedirectUrl, RefreshToken, Scope, TokenResponse, TokenUrl,
};
use serde::Deserialize;
use tiny_http::Server;

use super::callback::wait_for_callback;

const AUTH_URL: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const USERINFO_URL: &str = "https://openidconnect.googleapis.com/v1/userinfo";
const CALLBACK_PATH: &str = "/oauth2/callback";
const MAX_RESPONSE_BYTES: u64 = 65_536;
const SCOPES: [&str; 4] = [
    "openid",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/calendar.events",
    "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
];

pub(crate) struct GoogleIdentity {
    pub subject: String,
    pub email: String,
    pub name: Option<String>,
    pub access_token: AccessToken,
    pub refresh_token: Option<RefreshToken>,
}

#[derive(Deserialize)]
struct UserInfo {
    sub: String,
    email: String,
    name: Option<String>,
}

pub(crate) fn authorize(
    cancelled: &AtomicBool,
    expected_subject: Option<&str>,
) -> Result<GoogleIdentity, &'static str> {
    let client_id = option_env!("GOOGLE_OAUTH_CLIENT_ID")
        .filter(|value| !value.trim().is_empty())
        .ok_or("Google OAuth client is not configured.")?;
    let client_secret =
        option_env!("GOOGLE_OAUTH_CLIENT_SECRET").filter(|value| !value.trim().is_empty());

    let server =
        Server::http("127.0.0.1:0").map_err(|_| "Unable to start local authorization callback.")?;
    let address = match server.server_addr().to_ip() {
        Some(address) if address.ip().is_loopback() => address,
        _ => return Err("Unable to bind local authorization callback."),
    };
    let redirect = format!("http://127.0.0.1:{}{CALLBACK_PATH}", address.port());
    let mut client = BasicClient::new(ClientId::new(client_id.to_owned()))
        .set_auth_type(AuthType::RequestBody)
        .set_auth_uri(
            AuthUrl::new(AUTH_URL.to_owned()).map_err(|_| "Invalid OAuth configuration.")?,
        )
        .set_token_uri(
            TokenUrl::new(TOKEN_URL.to_owned()).map_err(|_| "Invalid OAuth configuration.")?,
        )
        .set_redirect_uri(
            RedirectUrl::new(redirect.clone()).map_err(|_| "Invalid callback address.")?,
        );
    if let Some(secret) = client_secret {
        client = client.set_client_secret(ClientSecret::new(secret.to_owned()));
    }

    let (challenge, verifier) = PkceCodeChallenge::new_random_sha256();
    let mut authorization = client
        .authorize_url(CsrfToken::new_random)
        .set_pkce_challenge(challenge)
        .add_extra_param("access_type", "offline")
        .add_extra_param("prompt", "consent")
        .add_extra_param("include_granted_scopes", "true");
    for scope in SCOPES {
        authorization = authorization.add_scope(Scope::new(scope.to_owned()));
    }
    let (url, state) = authorization.url();

    Command::new("/usr/bin/open")
        .arg(url.as_str())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "Unable to open the system browser.")?;

    let code = wait_for_callback(&server, &redirect, state.secret(), cancelled)?;

    let http = OAuthHttpClientBuilder::new()
        .redirect(oauth2::reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|_| "Unable to prepare Google authorization request.")?;
    let token = client
        .exchange_code(AuthorizationCode::new(code))
        .set_pkce_verifier(verifier)
        .request(&http)
        .map_err(|error| match error {
            oauth2::RequestTokenError::ServerResponse(response) => {
                exchange_failure(response.error().as_ref())
            }
            _ => "Google authorization failed. Check connection and try again.",
        })?;
    let scopes = token
        .scopes()
        .ok_or("Google did not confirm the granted Calendar permissions.")?;

    let has_scope = |required: &str| {
        scopes.iter().any(|granted| {
            granted.as_str() == required
                || (required == "https://www.googleapis.com/auth/userinfo.email"
                    && granted.as_str() == "email")
        })
    };

    if SCOPES.iter().any(|scope| !has_scope(scope)) {
        return Err("Google did not grant all required Calendar permissions.");
    }
    if SCOPES
        .iter()
        .any(|scope| !scopes.iter().any(|granted| granted.as_str() == *scope))
    {
        return Err("Google did not grant all required Calendar permissions.");
    }

    let http = reqwest::blocking::Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|_| "Unable to prepare Google account verification.")?;
    let mut response = http
        .get(USERINFO_URL)
        .bearer_auth(token.access_token().secret())
        .send()
        .map_err(|_| "Unable to verify Google account.")?;
    if !response.status().is_success() {
        return Err("Unable to verify Google account.");
    }
    if response
        .content_length()
        .is_some_and(|length| length > MAX_RESPONSE_BYTES)
    {
        return Err("Google account response was too large.");
    }
    let mut body = Vec::new();
    response
        .by_ref()
        .take(MAX_RESPONSE_BYTES + 1)
        .read_to_end(&mut body)
        .map_err(|_| "Unable to read Google account response.")?;
    if body.len() as u64 > MAX_RESPONSE_BYTES {
        return Err("Google account response was too large.");
    }
    let user: UserInfo =
        serde_json::from_slice(&body).map_err(|_| "Google account response was invalid.")?;
    if user.sub.is_empty() || user.email.is_empty() {
        return Err("Google account identity was incomplete.");
    }
    verify_expected_subject(expected_subject, &user.sub)?;

    Ok(GoogleIdentity {
        subject: user.sub,
        email: user.email,
        name: user.name,
        access_token: token.access_token().clone(),
        refresh_token: token.refresh_token().cloned(),
    })
}

pub(super) fn exchange_failure(code: &str) -> &'static str {
    match code {
        "invalid_client" | "unauthorized_client" | "invalid_request" => {
            "Google rejected the OAuth client of this build. Check GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET, then rebuild."
        }
        _ => "Google did not accept the authorization. Try again.",
    }
}

pub(super) fn verify_expected_subject(
    expected_subject: Option<&str>,
    actual_subject: &str,
) -> Result<(), &'static str> {
    if expected_subject.is_some_and(|expected| expected != actual_subject) {
        return Err("The authorized Google account does not match the account being reconnected.");
    }
    Ok(())
}
