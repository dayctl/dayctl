# Calendar provider foundation

Yellowey's native provider contracts live in `src-tauri/src/providers`. `ProviderId` is the persisted and IPC provider identifier; `provider_authority` scopes subjects to servers (empty for Google), so equal usernames on different CalDAV servers cannot collide. `CalendarProvider` defines availability, authentication, calendar discovery, paginated synchronization, idempotent creation, conditional update/deletion, credential invalidation and disconnection. `ProviderResolver` is the injection seam for deterministic provider tests. Provider transport types stay in each adapter.

Migration 0009 rebuilds the constrained `accounts` and `calendars` tables so they can represent Google and CalDAV identities. It copies their rows inside a transaction with foreign key enforcement disabled only for the parent-table reconstruction, restores enforcement immediately, then checks every existing foreign key. Triggers reject account/calendar provider mismatches. SQLite rows, identifiers, event data, presentation settings, external links, cursors, outbox records, and conflicts are retained. The migration does not enable CalDAV synchronization or expose a CalDAV connection flow.

Production synchronization resolves the persisted account provider and authority before obtaining credentials. `SyncEngine` owns account locks, generations, persistence, retry scheduling and lifecycle coordination; it calls `CalendarProvider` for authentication, paging, mutation execution and conflict inspection. Google's adapter owns Google API requests, token refresh, response mapping, stable event IDs, pagination/cursor errors and conditional mutations. Engine tests inject a fake CalDAV-shaped provider through the same resolver and synchronization path. Provider identity and calendar source mismatches are rejected before authentication or remote requests.

New outbox mutations use a versioned domain envelope (`StoredMutationV1`). The Google adapter decodes that value into Google event JSON. Legacy Google JSON remains recognized and replayable, so existing pending, retrying, processing, failed and conflicted records are not rewritten during migration. Updates and deletes require an ETag before sending a conditional request. When an update has no ETag, the provider is inspected and a conflict is recorded; when a delete has no ETag, a confirmed remote absence completes the delete, while an existing remote event becomes a conflict. Failed inspections remain retryable and are never treated as remote deletion.

Credentials use account, provider, authority, subject and purpose identities in the credential-store interface. The legacy Google OAuth identity deliberately maps to the existing Keychain service and subject key, so users do not need to reconnect; the persisted account uniqueness constraint keeps that legacy key isolated. Other identities include the account ID and receive separate provider/server Keychain namespaces. Secrets remain outside SQLite and provider mutation records.

CalDAV remains unavailable: no adapter is registered, so persisted CalDAV accounts are rejected before credentials or remote access. The existing Google connect/bootstrap flow still performs OAuth and calendar discovery in the accounts module; the new adapter handles sync authentication and refresh, but provider-driven connection and disconnection lifecycle is not yet complete. The provider catalog command reports backend availability and capabilities. Unsupported platforms expose unavailable providers instead of claiming sync support.

Google synchronization is registered through `GoogleProviderResolver`; the production `SyncEngine` uses only the `CalendarProvider` methods for authentication, discovery, paging, outbox mutations and conflict inspection. The Google adapter owns authenticated API requests, calendar-list pagination and response/error mapping. The initial OAuth authorization flow remains in the Google account bootstrap module because it owns the browser callback and provider consent flow; its resulting access token is passed to the resolved adapter as a one-time credential. CalDAV accounts can be represented in SQLite, but are not yet connectable or synchronizable.

## Phase B recurrence decisions

- Define canonical series identity independently from an expanded occurrence or provider resource identifier.
- Give each occurrence a stable identity derived from its canonical series and original start, including moved exceptions.
- Store a series master and exceptions without assuming each provider uses the same exception representation.
- Preserve the event's IANA time zone and wall-clock recurrence definition; do not reduce recurrence to UTC timestamps.
- Add range-based retrieval so providers can return only relevant expanded instances without making the local cache the recurrence authority.
- Keep Google's `singleEvents=true` expanded-instance behavior compatible while introducing explicit series-aware reads and writes.
- Treat a CalDAV resource ETag as a resource-level concurrency token. One resource may contain a master and exceptions, so updates must preserve unrelated components and use conditional resource writes.
- Make occurrence-level versus series-level edits explicit in the domain mutation; provider adapters map the choice to their own transport semantics.

Do not finalize recurring-event schema or identity constraints until these decisions are tested against Google exceptions and CalDAV resources containing both a series and exceptions.
