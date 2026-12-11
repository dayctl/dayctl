use std::io::Read;

use oauth2::url::Url;
use reqwest::blocking::{Client, Response};
use reqwest::header::{IF_MATCH, RETRY_AFTER};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

use super::{
    CalendarProvider, ProviderAccountIdentity, ProviderAvailability, ProviderCapabilities,
    ProviderCredential, ProviderError, ProviderErrorKind, ProviderEvent, ProviderId,
    ProviderResolver, SyncCursor, SyncPage,
};
use super::{DecodedMutation, StoredMutation, StoredMutationV1};
use crate::accounts::token::{GoogleTokenManager, TokenFailure};
use crate::events::model::EventInput;

#[cfg(test)]
pub(crate) fn encode_mutation(raw: &str) -> Result<Value, ()> {
    match StoredMutation::decode(raw).map_err(|_| ())? {
        DecodedMutation::LegacyGoogle(value) => Ok(value),
        DecodedMutation::Versioned(StoredMutationV1::Delete { provider_event_id }) => {
            Ok(serde_json::json!({"providerEventId": provider_event_id}))
        }
        DecodedMutation::Versioned(StoredMutationV1::Upsert { event }) => {
            let start = if event.all_day {
                serde_json::json!({"date": event.starts_at})
            } else {
                serde_json::json!({"dateTime": event.starts_at})
            };
            let end = if event.all_day {
                serde_json::json!({"date": event.ends_at})
            } else {
                serde_json::json!({"dateTime": event.ends_at})
            };
            Ok(
                serde_json::json!({"summary": event.title, "description": event.description,
                "location": event.location, "start": start, "end": end}),
            )
        }
    }
}

const BASE_URL: &str = "https://www.googleapis.com/calendar/v3/";
const MAX_RESPONSE_BYTES: u64 = 4 * 1024 * 1024;
const PAGE_SIZE: &str = "2500";

#[derive(Clone)]
pub struct GoogleApi {
    client: Client,
    base_url: Url,
}

#[derive(Debug)]
pub struct GoogleApiError {
    pub status: Option<u16>,
    pub reason: Option<String>,
    pub retry_after: Option<Duration>,
}

#[derive(Debug, Deserialize)]
pub struct EventPage {
    #[serde(default)]
    pub items: Vec<GoogleEvent>,
    #[serde(rename = "nextPageToken")]
    pub next_page_token: Option<String>,
    #[serde(rename = "nextSyncToken")]
    pub next_sync_token: Option<String>,
}

#[derive(Deserialize)]
struct CalendarListPage {
    #[serde(default)]
    items: Vec<CalendarListEntry>,
    #[serde(rename = "nextPageToken")]
    next_page_token: Option<String>,
}

#[derive(Deserialize)]
struct CalendarListEntry {
    id: String,
    summary: String,
    #[serde(rename = "accessRole")]
    access_role: String,
    #[serde(rename = "backgroundColor")]
    background_color: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleEvent {
    pub id: String,
    pub status: Option<String>,
    pub etag: Option<String>,
    pub summary: Option<String>,
    pub description: Option<String>,
    pub location: Option<String>,
    pub start: Option<GoogleEventDateTime>,
    pub end: Option<GoogleEventDateTime>,
    pub recurrence: Option<Vec<String>>,
    pub recurring_event_id: Option<String>,
    pub original_start_time: Option<GoogleEventDateTime>,
    pub created: Option<String>,
    pub updated: Option<String>,
    #[serde(flatten)]
    pub extra: serde_json::Map<String, Value>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleEventDateTime {
    pub date: Option<String>,
    pub date_time: Option<String>,
    pub time_zone: Option<String>,
    #[serde(flatten)]
    pub extra: serde_json::Map<String, Value>,
}

impl GoogleApi {
    pub fn new() -> Result<Self, GoogleApiError> {
        Self::with_base_url(BASE_URL, true)
    }

    pub(crate) fn with_base_url(base_url: &str, https_only: bool) -> Result<Self, GoogleApiError> {
        let client = Client::builder()
            .https_only(https_only)
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(30))
            .build()
            .map_err(|_| GoogleApiError::transport())?;
        let base_url = Url::parse(base_url).map_err(|_| GoogleApiError::transport())?;
        if https_only && base_url.scheme() != "https" {
            return Err(GoogleApiError::transport());
        }
        Ok(Self { client, base_url })
    }

    pub fn list_events_page(
        &self,
        access_token: &str,
        calendar_id: &str,
        sync_token: Option<&str>,
        page_token: Option<&str>,
    ) -> Result<EventPage, GoogleApiError> {
        if calendar_id.is_empty() || calendar_id.len() > 1024 {
            return Err(GoogleApiError::invalid());
        }
        let url = self.event_url(calendar_id, None)?;
        let mut request = self.client.get(url).bearer_auth(access_token).query(&[
            ("maxResults", PAGE_SIZE),
            ("singleEvents", "true"),
            ("showDeleted", "true"),
        ]);
        if let Some(token) = sync_token {
            request = request.query(&[("syncToken", token)]);
        }
        if let Some(token) = page_token {
            request = request.query(&[("pageToken", token)]);
        }
        let response = request.send().map_err(|_| GoogleApiError::transport())?;
        decode(response)
    }

    fn list_calendars_page(
        &self,
        access_token: &str,
        page_token: Option<&str>,
    ) -> Result<CalendarListPage, GoogleApiError> {
        let mut url = self.base_url.clone();
        url.path_segments_mut()
            .map_err(|_| GoogleApiError::invalid())?
            .pop_if_empty()
            .push("users")
            .push("me")
            .push("calendarList");
        let mut request = self
            .client
            .get(url)
            .bearer_auth(access_token)
            .query(&[("maxResults", "250")]);
        if let Some(token) = page_token {
            request = request.query(&[("pageToken", token)]);
        }
        decode(request.send().map_err(|_| GoogleApiError::transport())?)
    }

    pub fn get_event(
        &self,
        access_token: &str,
        calendar_id: &str,
        event_id: &str,
    ) -> Result<GoogleEvent, GoogleApiError> {
        let response = self
            .client
            .get(self.event_url(calendar_id, Some(event_id))?)
            .bearer_auth(access_token)
            .send()
            .map_err(|_| GoogleApiError::transport())?;
        decode(response)
    }

    pub fn insert_event(
        &self,
        access_token: &str,
        calendar_id: &str,
        event_id: &str,
        event: &Value,
    ) -> Result<GoogleEvent, GoogleApiError> {
        let mut payload = event.clone();
        let Some(object) = payload.as_object_mut() else {
            return Err(GoogleApiError::invalid());
        };
        object.insert("id".to_owned(), Value::String(event_id.to_owned()));
        let response = self
            .client
            .post(self.event_url(calendar_id, None)?)
            .bearer_auth(access_token)
            .json(&payload)
            .send()
            .map_err(|_| GoogleApiError::transport())?;
        decode(response)
    }

    pub fn patch_event(
        &self,
        access_token: &str,
        calendar_id: &str,
        event_id: &str,
        etag: Option<&str>,
        mutation: &Value,
    ) -> Result<GoogleEvent, GoogleApiError> {
        let mut request = self
            .client
            .patch(self.event_url(calendar_id, Some(event_id))?)
            .bearer_auth(access_token)
            .json(mutation);
        if let Some(etag) = etag {
            request = request.header(IF_MATCH, etag);
        }
        decode(request.send().map_err(|_| GoogleApiError::transport())?)
    }

    pub fn delete_event(
        &self,
        access_token: &str,
        calendar_id: &str,
        event_id: &str,
        etag: Option<&str>,
    ) -> Result<(), GoogleApiError> {
        let mut request = self
            .client
            .delete(self.event_url(calendar_id, Some(event_id))?)
            .bearer_auth(access_token);
        if let Some(etag) = etag {
            request = request.header(IF_MATCH, etag);
        }
        let response = request.send().map_err(|_| GoogleApiError::transport())?;
        if response.status().is_success() || response.status().as_u16() == 404 {
            return Ok(());
        }
        Err(decode_error(response))
    }

    pub fn list_instances(
        &self,
        access_token: &str,
        calendar_id: &str,
        event_id: &str,
        page_token: Option<&str>,
    ) -> Result<EventPage, GoogleApiError> {
        let mut url = self.event_url(calendar_id, Some(event_id))?;
        url.path_segments_mut()
            .map_err(|_| GoogleApiError::invalid())?
            .push("instances");
        let mut request = self
            .client
            .get(url)
            .bearer_auth(access_token)
            .query(&[("maxResults", PAGE_SIZE)]);
        if let Some(token) = page_token {
            request = request.query(&[("pageToken", token)]);
        }
        decode(request.send().map_err(|_| GoogleApiError::transport())?)
    }

    fn event_url(&self, calendar_id: &str, event_id: Option<&str>) -> Result<Url, GoogleApiError> {
        let mut url = self.base_url.clone();
        let mut path = url
            .path_segments_mut()
            .map_err(|_| GoogleApiError::invalid())?;
        path.pop_if_empty()
            .push("calendars")
            .push(calendar_id)
            .push("events");
        if let Some(event_id) = event_id {
            path.push(event_id);
        }
        drop(path);
        Ok(url)
    }
}

pub struct GoogleProvider {
    api: GoogleApi,
    tokens: Option<std::sync::Arc<GoogleTokenManager>>,
    configured: bool,
}

pub struct GoogleProviderResolver {
    provider: GoogleProvider,
}

impl GoogleProviderResolver {
    pub fn production() -> Result<Self, GoogleApiError> {
        Ok(Self {
            provider: GoogleProvider::production()?,
        })
    }
    #[cfg(test)]
    pub(crate) fn with_provider(provider: GoogleProvider) -> Self {
        Self { provider }
    }
}

impl ProviderResolver for GoogleProviderResolver {
    fn resolve(
        &self,
        identity: &ProviderAccountIdentity,
    ) -> Result<&dyn CalendarProvider, ProviderError> {
        if identity.provider != ProviderId::Google
            || identity.authority.as_deref().unwrap_or_default() != ""
        {
            return Err(ProviderError {
                kind: ProviderErrorKind::Unavailable,
                retry_after: None,
            });
        }
        Ok(&self.provider)
    }
}

impl GoogleProvider {
    pub fn production() -> Result<Self, GoogleApiError> {
        let tokens = GoogleTokenManager::from_keychain()
            .ok()
            .map(std::sync::Arc::new);
        Ok(Self {
            api: GoogleApi::new()?,
            configured: tokens.is_some(),
            tokens,
        })
    }

    #[cfg(test)]
    pub(crate) fn with_api(
        api: GoogleApi,
        tokens: Option<std::sync::Arc<GoogleTokenManager>>,
    ) -> Self {
        Self {
            api,
            configured: true,
            tokens,
        }
    }

    fn request<T>(
        &self,
        credential: &mut ProviderCredential,
        call: impl Fn(&str) -> Result<T, GoogleApiError>,
    ) -> Result<T, ProviderError> {
        if credential.account_id().is_empty() || credential.subject().is_empty() {
            return Err(ProviderError {
                kind: ProviderErrorKind::Account,
                retry_after: None,
            });
        }
        match call(credential.secret()) {
            Err(error) if error.status == Some(401) => {
                let Some(tokens) = &self.tokens else {
                    return Err(provider_error(error));
                };
                tokens.invalidate(credential.subject());
                match tokens.access_token(credential.subject()) {
                    Ok(token) => {
                        credential.set_secret(token);
                        call(credential.secret()).map_err(provider_error)
                    }
                    Err(TokenFailure::ReconnectRequired) => Err(ProviderError {
                        kind: ProviderErrorKind::Authentication,
                        retry_after: None,
                    }),
                    Err(TokenFailure::TemporarilyUnavailable) => Err(ProviderError {
                        kind: ProviderErrorKind::TemporarilyUnavailable,
                        retry_after: Some(Duration::from_secs(30)),
                    }),
                }
            }
            result => result.map_err(provider_error),
        }
    }
}

impl CalendarProvider for GoogleProvider {
    fn id(&self) -> ProviderId {
        ProviderId::Google
    }
    fn availability(&self) -> ProviderAvailability {
        ProviderAvailability {
            available: self.configured,
            reason: (!self.configured).then_some("Google OAuth is not configured in this build."),
        }
    }
    fn capabilities(&self) -> ProviderCapabilities {
        ProviderCapabilities {
            calendar_discovery: true,
            incremental_sync: true,
            conditional_updates: true,
            conditional_deletes: true,
            idempotent_creation: true,
        }
    }

    fn authenticate(
        &self,
        account: &ProviderAccountIdentity,
        supplied: Option<&str>,
    ) -> Result<ProviderCredential, ProviderError> {
        let token = if let Some(token) = supplied {
            token.to_owned()
        } else {
            self.tokens
                .as_ref()
                .ok_or(ProviderError {
                    kind: ProviderErrorKind::Unavailable,
                    retry_after: None,
                })?
                .access_token(&account.subject)
                .map_err(|failure| ProviderError {
                    kind: match failure {
                        TokenFailure::ReconnectRequired => ProviderErrorKind::Authentication,
                        TokenFailure::TemporarilyUnavailable => {
                            ProviderErrorKind::TemporarilyUnavailable
                        }
                    },
                    retry_after: None,
                })?
        };
        Ok(ProviderCredential::new(
            &account.account_id,
            &account.subject,
            token,
        ))
    }

    fn discover_calendars(
        &self,
        credential: &mut ProviderCredential,
    ) -> Result<Vec<super::ProviderCalendar>, ProviderError> {
        let mut calendars = Vec::new();
        let mut page_token = None;
        for _ in 0..100 {
            let page = self.request(credential, |token| {
                self.api.list_calendars_page(token, page_token.as_deref())
            })?;
            if calendars.len() + page.items.len() > 5_000 {
                return Err(ProviderError {
                    kind: ProviderErrorKind::MalformedResponse,
                    retry_after: None,
                });
            }
            calendars.extend(page.items.into_iter().filter_map(|calendar| {
                Some(super::ProviderCalendar {
                    provider_calendar_id: calendar.id,
                    name: calendar.summary,
                    access_level: crate::calendars::model::AccessLevel::from_provider(
                        &calendar.access_role,
                    )?,
                    color: calendar.background_color,
                })
            }));
            let Some(next) = page.next_page_token else {
                return Ok(calendars);
            };
            page_token = Some(next);
        }
        Err(ProviderError {
            kind: ProviderErrorKind::MalformedResponse,
            retry_after: None,
        })
    }

    fn synchronize_page(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        cursor: Option<&SyncCursor>,
        page: Option<&str>,
        free_busy: bool,
    ) -> Result<SyncPage, ProviderError> {
        let page = self.request(credential, |token| {
            self.api
                .list_events_page(token, calendar_id, cursor.map(|c| c.0.as_str()), page)
        })?;
        let events = page
            .items
            .into_iter()
            .map(|event| provider_event(event, free_busy))
            .collect::<Result<Vec<_>, _>>()?;
        Ok(SyncPage {
            events,
            next_page: page.next_page_token,
            next_cursor: page.next_sync_token.map(SyncCursor),
        })
    }

    fn decode_mutation(&self, raw: &str) -> Result<StoredMutationV1, ProviderError> {
        match StoredMutation::decode(raw).map_err(|_| ProviderError {
            kind: ProviderErrorKind::MalformedResponse,
            retry_after: None,
        })? {
            DecodedMutation::Versioned(mutation) => Ok(mutation),
            DecodedMutation::LegacyGoogle(value) => {
                if let Some(id) = value.get("providerEventId").and_then(Value::as_str) {
                    return Ok(StoredMutationV1::Delete {
                        provider_event_id: Some(id.to_owned()),
                    });
                }
                let start: GoogleEventDateTime =
                    serde_json::from_value(value.get("start").cloned().ok_or(ProviderError {
                        kind: ProviderErrorKind::MalformedResponse,
                        retry_after: None,
                    })?)
                    .map_err(|_| ProviderError {
                        kind: ProviderErrorKind::MalformedResponse,
                        retry_after: None,
                    })?;
                let end: GoogleEventDateTime =
                    serde_json::from_value(value.get("end").cloned().ok_or(ProviderError {
                        kind: ProviderErrorKind::MalformedResponse,
                        retry_after: None,
                    })?)
                    .map_err(|_| ProviderError {
                        kind: ProviderErrorKind::MalformedResponse,
                        retry_after: None,
                    })?;
                let (all_day, starts_at, ends_at) =
                    map_range(&start, &end).ok_or(ProviderError {
                        kind: ProviderErrorKind::MalformedResponse,
                        retry_after: None,
                    })?;
                Ok(StoredMutationV1::Upsert {
                    event: EventInput {
                        title: value
                            .get("summary")
                            .and_then(Value::as_str)
                            .unwrap_or("(No title)")
                            .to_owned(),
                        description: value
                            .get("description")
                            .and_then(Value::as_str)
                            .map(str::to_owned),
                        location: value
                            .get("location")
                            .and_then(Value::as_str)
                            .map(str::to_owned),
                        all_day,
                        starts_at,
                        ends_at,
                        ..EventInput::default()
                    },
                })
            }
        }
    }

    fn create_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event: &EventInput,
        idempotency_key: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        let id = stable_event_id(idempotency_key).map_err(|_| ProviderError {
            kind: ProviderErrorKind::MalformedResponse,
            retry_after: None,
        })?;
        let body = encode_event(event);
        let remote = self.request(credential, |token| {
            match self.api.get_event(token, calendar_id, &id) {
                Ok(existing) => Ok(existing),
                Err(error) if error.status == Some(404) => {
                    self.api.insert_event(token, calendar_id, &id, &body)
                }
                Err(error) => Err(error),
            }
        })?;
        provider_event(remote, false)
    }

    fn update_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        event: &EventInput,
        if_match: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        self.request(credential, |token| {
            self.api.patch_event(
                token,
                calendar_id,
                event_id,
                Some(if_match),
                &encode_event(event),
            )
        })
        .and_then(|event| provider_event(event, false))
    }

    fn delete_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        if_match: &str,
    ) -> Result<(), ProviderError> {
        self.request(credential, |token| {
            self.api
                .delete_event(token, calendar_id, event_id, Some(if_match))
        })
    }

    fn inspect_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        match self.request(credential, |token| {
            self.api.get_event(token, calendar_id, event_id)
        }) {
            Ok(event) => provider_event(event, false).map(Some),
            Err(error) if error.kind == ProviderErrorKind::MissingResource => Ok(None),
            Err(error) => Err(error),
        }
    }

    fn decode_event_snapshot(&self, raw: &str) -> Result<ProviderEvent, ProviderError> {
        map_conflict_snapshot(raw)
    }

    fn invalidate_credentials(&self, identity: &ProviderAccountIdentity) {
        if let Some(tokens) = &self.tokens {
            tokens.invalidate(&identity.subject);
        }
    }
    fn disconnect(&self, identity: &ProviderAccountIdentity) -> Result<bool, ProviderError> {
        let revoked =
            crate::accounts::google::revoke_refresh_token(&identity.subject).map_err(|_| {
                ProviderError {
                    kind: ProviderErrorKind::Unavailable,
                    retry_after: None,
                }
            })?;
        crate::accounts::google::remove_refresh_token(&identity.subject).map_err(|_| {
            ProviderError {
                kind: ProviderErrorKind::Unavailable,
                retry_after: None,
            }
        })?;
        self.invalidate_credentials(identity);
        Ok(revoked)
    }
}

fn provider_error(error: GoogleApiError) -> ProviderError {
    let kind = match (error.status, error.reason.as_deref()) {
        (Some(401), _) => ProviderErrorKind::Authentication,
        (Some(403), Some("rateLimitExceeded" | "userRateLimitExceeded")) | (Some(429), _) => {
            ProviderErrorKind::RateLimited
        }
        (Some(403), _) => ProviderErrorKind::Permission,
        (Some(404), _) => ProviderErrorKind::MissingResource,
        (Some(410), _) => ProviderErrorKind::CursorExpired,
        (Some(412), _) => ProviderErrorKind::Conflict,
        (Some(400 | 502), _) => ProviderErrorKind::MalformedResponse,
        (None, _) | (Some(500..=599), _) => ProviderErrorKind::Network,
        _ => ProviderErrorKind::Account,
    };
    ProviderError {
        kind,
        retry_after: error.retry_after,
    }
}

fn stable_event_id(value: &str) -> Result<String, ()> {
    Ok(uuid::Uuid::parse_str(value)
        .map_err(|_| ())?
        .simple()
        .to_string())
}

fn encode_event(event: &EventInput) -> Value {
    let key = if event.all_day { "date" } else { "dateTime" };
    serde_json::json!({"summary":event.title,"description":event.description,"location":event.location,"start":{key:event.starts_at},"end":{key:event.ends_at}})
}

fn provider_event(event: GoogleEvent, free_busy: bool) -> Result<ProviderEvent, ProviderError> {
    map_google_event(event, free_busy)
}

pub(crate) fn map_google_event(
    event: GoogleEvent,
    free_busy: bool,
) -> Result<ProviderEvent, ProviderError> {
    if event.id.is_empty() || event.id.len() > 1024 {
        return Err(ProviderError {
            kind: ProviderErrorKind::MalformedResponse,
            retry_after: None,
        });
    }
    let payload = if free_busy {
        serde_json::json!({"id": &event.id, "status": &event.status, "etag": &event.etag,
            "start": &event.start, "end": &event.end, "recurringEventId": &event.recurring_event_id,
            "originalStartTime": &event.original_start_time})
    } else {
        serde_json::to_value(&event).map_err(|_| ProviderError {
            kind: ProviderErrorKind::MalformedResponse,
            retry_after: None,
        })?
    };
    let deleted = event.status.as_deref() == Some("cancelled");
    let content = if deleted {
        None
    } else {
        let start = event.start.as_ref().ok_or(ProviderError {
            kind: ProviderErrorKind::MalformedResponse,
            retry_after: None,
        })?;
        let end = event.end.as_ref().ok_or(ProviderError {
            kind: ProviderErrorKind::MalformedResponse,
            retry_after: None,
        })?;
        let (all_day, starts_at, ends_at) = map_range(start, end).ok_or(ProviderError {
            kind: ProviderErrorKind::MalformedResponse,
            retry_after: None,
        })?;
        let input = EventInput {
            calendar_id: None,
            title: if free_busy {
                "Busy".into()
            } else {
                event.summary.clone().unwrap_or_else(|| "(No title)".into())
            },
            all_day,
            starts_at,
            ends_at,
            location: if free_busy {
                None
            } else {
                event.location.clone()
            },
            description: if free_busy {
                None
            } else {
                event.description.clone()
            },
        };
        Some(
            crate::events::validation::validate_event(input).map_err(|_| ProviderError {
                kind: ProviderErrorKind::MalformedResponse,
                retry_after: None,
            })?,
        )
    };
    let recurrence = event
        .recurrence
        .as_ref()
        .and_then(|value| serde_json::to_string(value).ok());
    Ok(ProviderEvent {
        provider_event_id: event.id,
        etag: event.etag,
        provider_payload: serde_json::to_string(&payload).map_err(|_| ProviderError {
            kind: ProviderErrorKind::MalformedResponse,
            retry_after: None,
        })?,
        recurrence,
        event: content,
        deleted,
        created_at: event.created,
        updated_at: event.updated,
    })
}

pub(crate) fn map_conflict_snapshot(raw: &str) -> Result<ProviderEvent, ProviderError> {
    let event = serde_json::from_str::<GoogleEvent>(raw).map_err(|_| ProviderError {
        kind: ProviderErrorKind::MalformedResponse,
        retry_after: None,
    })?;
    map_google_event(event, false)
}

fn map_range(
    start: &GoogleEventDateTime,
    end: &GoogleEventDateTime,
) -> Option<(bool, String, String)> {
    match (&start.date, &end.date, &start.date_time, &end.date_time) {
        (Some(start), Some(end), None, None) => Some((true, start.clone(), end.clone())),
        (None, None, Some(start), Some(end)) => Some((
            false,
            normalize_google_timestamp(start)?,
            normalize_google_timestamp(end)?,
        )),
        _ => None,
    }
}

fn normalize_google_timestamp(value: &str) -> Option<String> {
    let timestamp =
        time::OffsetDateTime::parse(value, &time::format_description::well_known::Rfc3339)
            .ok()?
            .to_offset(time::UtcOffset::UTC);
    Some(crate::events::validation::format_timestamp(timestamp))
}

fn decode<T: for<'de> Deserialize<'de>>(response: Response) -> Result<T, GoogleApiError> {
    if !response.status().is_success() {
        return Err(decode_error(response));
    }
    let mut body = Vec::new();
    response
        .take(MAX_RESPONSE_BYTES + 1)
        .read_to_end(&mut body)
        .map_err(|_| GoogleApiError::transport())?;
    if body.len() as u64 > MAX_RESPONSE_BYTES {
        return Err(GoogleApiError::oversized());
    }
    serde_json::from_slice(&body).map_err(|_| GoogleApiError::malformed())
}

fn decode_error(response: Response) -> GoogleApiError {
    let status = response.status().as_u16();
    let retry_after = response
        .headers()
        .get(RETRY_AFTER)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| {
            value
                .parse::<u64>()
                .ok()
                .map(Duration::from_secs)
                .or_else(|| {
                    time::OffsetDateTime::parse(
                        value,
                        &time::format_description::well_known::Rfc2822,
                    )
                    .ok()
                    .map(|when| {
                        Duration::from_secs(
                            when.unix_timestamp()
                                .saturating_sub(time::OffsetDateTime::now_utc().unix_timestamp())
                                .max(0) as u64,
                        )
                    })
                })
        });
    let mut body = Vec::new();
    let _ = response.take(64 * 1024).read_to_end(&mut body);
    let reason = serde_json::from_slice::<Value>(&body)
        .ok()
        .and_then(|value| {
            value["error"]["errors"][0]["reason"]
                .as_str()
                .map(str::to_owned)
        });
    GoogleApiError {
        status: Some(status),
        reason,
        retry_after,
    }
}

impl GoogleApiError {
    fn transport() -> Self {
        Self {
            status: None,
            reason: None,
            retry_after: None,
        }
    }
    fn invalid() -> Self {
        Self {
            status: Some(400),
            reason: Some("invalidRequest".into()),
            retry_after: None,
        }
    }
    fn malformed() -> Self {
        Self {
            status: Some(502),
            reason: Some("invalidProviderResponse".into()),
            retry_after: None,
        }
    }
    fn oversized() -> Self {
        Self {
            status: Some(502),
            reason: Some("responseTooLarge".into()),
            retry_after: None,
        }
    }
}

#[cfg(test)]
mod tests {
    use std::thread;

    use tiny_http::{Response as StubResponse, Server};

    use super::{GoogleApi, encode_mutation};
    use crate::events::model::EventInput;
    use crate::providers::{
        CalendarProvider, ProviderCredential, StoredMutation, StoredMutationV1,
    };

    #[test]
    fn mutation_adapter_encodes_domain_values_and_preserves_legacy_google_json() {
        let stored = StoredMutation::encode(StoredMutationV1::Upsert {
            event: EventInput {
                title: "Domain event".to_owned(),
                all_day: true,
                starts_at: "2026-12-01".to_owned(),
                ends_at: "2026-12-03".to_owned(),
                ..EventInput::default()
            },
        })
        .unwrap();
        let encoded = encode_mutation(&stored).unwrap();
        assert_eq!(encoded["summary"], "Domain event");
        assert_eq!(encoded["start"]["date"], "2026-12-01");
        assert_eq!(encoded["end"]["date"], "2026-12-03");
        let legacy =
            encode_mutation(r#"{"summary":"legacy","start":{"date":"2026-12-01"}}"#).unwrap();
        assert_eq!(legacy["summary"], "legacy");
    }

    #[test]
    fn production_adapter_deserializes_and_paginates_real_event_json() {
        let server = Server::http("127.0.0.1:0").unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let handle = thread::spawn(move || {
            for body in [
                r#"{"items":[{"id":"one","status":"confirmed","etag":"\"a\"","summary":"First","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextPageToken":"page/2"}"#,
                r#"{"items":[{"id":"two","status":"cancelled","start":{"dateTime":"2026-12-07T09:00:00+01:00"},"end":{"dateTime":"2026-12-07T10:00:00+01:00"}}],"nextSyncToken":"opaque"}"#,
            ] {
                let request = server.recv().unwrap();
                assert!(
                    request.url().contains("calendar%40example.com")
                        || request.url().contains("calendar@example.com")
                );
                request.respond(StubResponse::from_string(body)).unwrap();
            }
        });
        let api =
            GoogleApi::with_base_url(&format!("http://{address}/calendar/v3/"), false).unwrap();
        let first = api
            .list_events_page("safe", "calendar@example.com", None, None)
            .unwrap();
        assert_eq!(first.items[0].summary.as_deref(), Some("First"));
        assert_eq!(first.next_page_token.as_deref(), Some("page/2"));
        let next = api
            .list_events_page(
                "safe",
                "calendar@example.com",
                None,
                first.next_page_token.as_deref(),
            )
            .unwrap();
        assert_eq!(next.items[0].status.as_deref(), Some("cancelled"));
        assert_eq!(
            next.items[0].start.as_ref().unwrap().date_time.as_deref(),
            Some("2026-12-07T09:00:00+01:00")
        );
        assert_eq!(next.next_sync_token.as_deref(), Some("opaque"));
        handle.join().unwrap();
    }

    #[test]
    fn adapter_owns_calendar_discovery_mapping_and_pagination() {
        let server = Server::http("127.0.0.1:0").unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let handle = thread::spawn(move || {
            for body in [
                r##"{"items":[{"id":"primary","summary":"Primary","accessRole":"owner","backgroundColor":"#336699"}],"nextPageToken":"second"}"##,
                r#"{"items":[{"id":"shared","summary":"Shared","accessRole":"reader"}]}"#,
            ] {
                let request = server.recv().unwrap();
                assert!(request.url().contains("calendarList"));
                assert!(request.url().contains("maxResults=250"));
                request.respond(StubResponse::from_string(body)).unwrap();
            }
        });
        let api =
            GoogleApi::with_base_url(&format!("http://{address}/calendar/v3/"), false).unwrap();
        let provider = super::GoogleProvider::with_api(api, None);
        let mut credential =
            ProviderCredential::new("account-id", "subject", "access-token".into());
        let calendars = provider.discover_calendars(&mut credential).unwrap();
        assert_eq!(calendars.len(), 2);
        assert_eq!(calendars[0].provider_calendar_id, "primary");
        assert_eq!(calendars[0].color.as_deref(), Some("#336699"));
        assert_eq!(
            calendars[0].access_level,
            crate::calendars::model::AccessLevel::Owner
        );
        assert_eq!(
            calendars[1].access_level,
            crate::calendars::model::AccessLevel::Reader
        );
        handle.join().unwrap();
    }
}
