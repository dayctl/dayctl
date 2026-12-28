use super::{TokenFailure, TokenGrant, TokenRefresher};
use oauth2::basic::BasicClient;
use oauth2::reqwest::blocking::ClientBuilder;
use oauth2::{AuthType, ClientId, ClientSecret, RefreshToken, TokenResponse, TokenUrl};
use std::time::Duration;

pub(super) struct OAuthRefreshClient {
    client_id: String,
    client_secret: Option<String>,
    token_url: TokenUrl,
    http: oauth2::reqwest::blocking::Client,
}

impl OAuthRefreshClient {
    pub(super) fn new(
        client_id: &str,
        client_secret: Option<&str>,
        token_url: &str,
    ) -> Result<Self, TokenFailure> {
        let token_url = TokenUrl::new(token_url.to_owned())
            .map_err(|_| TokenFailure::TemporarilyUnavailable)?;
        let http = ClientBuilder::new()
            .https_only(true)
            .redirect(oauth2::reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(20))
            .build()
            .map_err(|_| TokenFailure::TemporarilyUnavailable)?;
        Ok(Self {
            client_id: client_id.to_owned(),
            client_secret: client_secret.map(str::to_owned),
            token_url,
            http,
        })
    }
}

pub(super) fn refresh_failure(code: &str) -> TokenFailure {
    match code {
        "invalid_grant"
        | "invalid_client"
        | "unauthorized_client"
        | "invalid_request"
        | "interaction_required"
        | "consent_required"
        | "login_required" => TokenFailure::ReconnectRequired,
        _ => TokenFailure::TemporarilyUnavailable,
    }
}

impl TokenRefresher for OAuthRefreshClient {
    fn refresh(&self, refresh_token: &str) -> Result<TokenGrant, TokenFailure> {
        let mut client = BasicClient::new(ClientId::new(self.client_id.clone()))
            .set_auth_type(AuthType::RequestBody)
            .set_token_uri(self.token_url.clone());
        if let Some(secret) = &self.client_secret {
            client = client.set_client_secret(ClientSecret::new(secret.clone()));
        }
        let token = client
            .exchange_refresh_token(&RefreshToken::new(refresh_token.to_owned()))
            .request(&self.http)
            .map_err(|error| match error {
                oauth2::RequestTokenError::ServerResponse(response) => {
                    refresh_failure(response.error().as_ref())
                }
                _ => TokenFailure::TemporarilyUnavailable,
            })?;
        Ok(TokenGrant {
            access_token: token.access_token().secret().clone(),
            expires_in: token.expires_in().unwrap_or(Duration::from_secs(3600)),
            refresh_token: token.refresh_token().map(|value| value.secret().clone()),
        })
    }
}
