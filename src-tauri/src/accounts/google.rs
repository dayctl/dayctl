use std::io::Read;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use oauth2::basic::BasicClient;
use oauth2::reqwest::blocking::ClientBuilder as OAuthHttpClientBuilder;
use oauth2::{
    AccessToken, AuthType, AuthUrl, AuthorizationCode, ClientId, ClientSecret, CsrfToken,
    PkceCodeChallenge, RedirectUrl, RefreshToken, Scope, TokenResponse, TokenUrl,
};
use serde::Deserialize;
use tiny_http::{Header, Method, Response, Server};

const AUTH_URL: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const USERINFO_URL: &str = "https://openidconnect.googleapis.com/v1/userinfo";
const REVOKE_URL: &str = "https://oauth2.googleapis.com/revoke";
const CALLBACK_PATH: &str = "/oauth2/callback";
pub(super) const KEYCHAIN_SERVICE: &str = "app.yellowey.calendar:google";
const MAX_RESPONSE_BYTES: u64 = 65_536;
const SESSION_LIFETIME: Duration = Duration::from_secs(180);
const SCOPES: [&str; 4] = [
    "openid",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/calendar.events",
    "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
];

pub struct GoogleIdentity {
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

pub fn authorize(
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

fn exchange_failure(code: &str) -> &'static str {
    match code {
        "invalid_client" | "unauthorized_client" | "invalid_request" => {
            "Google rejected the OAuth client of this build. Check GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET, then rebuild."
        }
        _ => "Google did not accept the authorization. Try again.",
    }
}

fn verify_expected_subject(
    expected_subject: Option<&str>,
    actual_subject: &str,
) -> Result<(), &'static str> {
    if expected_subject.is_some_and(|expected| expected != actual_subject) {
        return Err("The authorized Google account does not match the account being reconnected.");
    }
    Ok(())
}

fn wait_for_callback(
    server: &Server,
    redirect: &str,
    expected_state: &str,
    cancelled: &AtomicBool,
) -> Result<String, &'static str> {
    let expected = oauth2::url::Url::parse(redirect).map_err(|_| "Invalid callback address.")?;
    let expected_host = format!(
        "{}:{}",
        expected.host_str().ok_or("Invalid callback address.")?,
        expected.port().ok_or("Invalid callback address.")?
    );
    let deadline = Instant::now() + SESSION_LIFETIME;
    while Instant::now() < deadline {
        if cancelled.load(Ordering::SeqCst) {
            return Err("Google authorization was cancelled.");
        }
        let Some(request) = server
            .recv_timeout(Duration::from_millis(500))
            .map_err(|_| "Google authorization callback failed.")?
        else {
            continue;
        };
        let raw = request.url();
        let request_size = raw.len()
            + request
                .headers()
                .iter()
                .map(|header| header.field.as_str().len() + header.value.as_str().len())
                .sum::<usize>();
        let host_matches = request
            .headers()
            .iter()
            .any(|header| header.field.equiv("Host") && header.value.as_str() == expected_host);
        if request.method() != &Method::Get || request_size > 8192 || !host_matches {
            respond(request, 400, "Invalid response. Return to Yellowey.");
            continue;
        }
        let callback = oauth2::url::Url::parse(&format!("http://127.0.0.1{raw}"))
            .map_err(|_| "Google authorization response was invalid.")?;
        if callback.path() != CALLBACK_PATH || callback.host_str() != Some("127.0.0.1") {
            respond(request, 404, "Return to Yellowey to finish authorization.");
            continue;
        }
        let mut code = None;
        let mut state = None;
        let mut error = None;
        let mut duplicate = false;
        for (key, value) in callback.query_pairs() {
            match key.as_ref() {
                "code" if code.is_none() => code = Some(value.into_owned()),
                "code" => duplicate = true,
                "state" if state.is_none() => state = Some(value.into_owned()),
                "state" => duplicate = true,
                "error" if error.is_none() => error = Some(value.into_owned()),
                "error" => duplicate = true,
                _ => {}
            }
        }
        let Some(state) = state else {
            respond(request, 400, "Invalid response. Return to Yellowey.");
            continue;
        };
        if duplicate || state != expected_state {
            respond(request, 400, "Invalid response. Return to Yellowey.");
            continue;
        }
        if let Some(error) = error {
            respond(request, 200, "Authorization ended. Return to Yellowey.");
            if error == "access_denied" {
                return Err("Google authorization was cancelled.");
            }
            return Err("Google authorization was not completed.");
        }
        let Some(code) = code else {
            respond(request, 400, "Invalid response. Return to Yellowey.");
            continue;
        };
        if code.len() > 4096 || state.len() > 1024 {
            respond(request, 400, "Invalid response. Return to Yellowey.");
            continue;
        }
        if expected.path() != callback.path() || expected.host_str() != callback.host_str() {
            respond(request, 400, "Invalid response. Return to Yellowey.");
            continue;
        }
        respond(
            request,
            200,
            "Authorization complete. You can return to Yellowey.",
        );
        return Ok(code);
    }
    Err("Google authorization timed out. Try again.")
}

fn respond(request: tiny_http::Request, status: u16, text: &'static str) {
    let response = Response::from_string(format!(
        "<!doctype html><meta charset=\"utf-8\"><title>Yellowey</title><p>{text}</p>"
    ))
    .with_status_code(status)
    .with_header(
        Header::from_bytes("Content-Type", "text/html; charset=utf-8").expect("static header"),
    )
    .with_header(Header::from_bytes("Cache-Control", "no-store").expect("static header"));
    let _ = request.respond(response);
}

pub fn save_refresh_token(subject: &str, token: Option<&str>) -> Result<(), &'static str> {
    use super::credentials::{CredentialError, CredentialStore, MacKeychain};
    let identity = refresh_credential_identity(subject);

    let Some(token) = token else {
        if MacKeychain.get_for(&identity).is_err() {
            return Err(
                "Google did not provide a refresh credential. Reconnect and approve offline access.",
            );
        }
        return Ok(());
    };
    MacKeychain
        .save_for(&identity, token)
        .map_err(|error| match error {
            CredentialError::Missing | CredentialError::Unavailable => {
                "Unable to store Google credential in macOS Keychain."
            }
        })
}

pub fn remove_refresh_token(subject: &str) -> Result<(), &'static str> {
    use super::credentials::{CredentialStore, MacKeychain};
    MacKeychain
        .remove_for(&refresh_credential_identity(subject))
        .map_err(|_| "Unable to remove Google credential from macOS Keychain.")
}

pub fn revoke_refresh_token(subject: &str) -> Result<bool, &'static str> {
    use super::credentials::{CredentialError, CredentialStore, MacKeychain, may_revoke_grants};
    if !may_revoke_grants() {
        return Ok(false);
    }
    let token = match MacKeychain.get_for(&refresh_credential_identity(subject)) {
        Ok(token) => token,
        Err(CredentialError::Missing) => return Ok(false),
        Err(_) => return Err("Unable to read Google credential from macOS Keychain."),
    };
    let http = reqwest::blocking::Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|_| "Unable to prepare Google revocation request.")?;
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
        Err(_) => return Ok(false),
    };
    Ok(response.status().is_success() || response.status().as_u16() == 400)
}

fn refresh_credential_identity(subject: &str) -> crate::providers::ProviderCredentialIdentity {
    crate::providers::ProviderCredentialIdentity {
        account_id: String::new(),
        provider: crate::providers::ProviderId::Google,
        authority: None,
        subject: subject.to_owned(),
        purpose: crate::providers::CredentialPurpose::OAuthRefreshToken,
    }
}

#[cfg(test)]
mod tests {
    use std::{io::Write, net::TcpStream, sync::atomic::AtomicBool, thread, time::Duration};

    use tiny_http::Server;

    use super::{verify_expected_subject, wait_for_callback};

    #[test]
    fn reconnect_identity_mismatch_is_rejected_before_credentials_are_saved() {
        assert!(verify_expected_subject(Some("account-a"), "account-a").is_ok());
        assert!(verify_expected_subject(Some("account-a"), "account-b").is_err());
        assert!(verify_expected_subject(None, "account-b").is_ok());
    }

    #[test]
    fn callback_requires_the_exact_loopback_host_and_state() {
        let server = Server::http("127.0.0.1:0").unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let redirect = format!(
            "http://127.0.0.1:{}{}",
            address.port(),
            super::CALLBACK_PATH
        );
        let sender = thread::spawn(move || {
            thread::sleep(Duration::from_millis(10));
            let mut socket = TcpStream::connect(address).unwrap();
            socket.write_all(b"GET /oauth2/callback?state=expected&code=first HTTP/1.1\r\nHost: attacker\r\nConnection: close\r\n\r\n").unwrap();
            drop(socket);
            let mut socket = TcpStream::connect(address).unwrap();
            write!(socket, "GET /oauth2/callback?state=expected&code=valid HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\n\r\n", address.port()).unwrap();
        });
        let code =
            wait_for_callback(&server, &redirect, "expected", &AtomicBool::new(false)).unwrap();
        assert_eq!(code, "valid");
        sender.join().unwrap();
    }
}
