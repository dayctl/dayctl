# Calendar providers

Synchronization is split between a provider-independent engine and one adapter per provider. Google Calendar is the only adapter. CalDAV accounts can be represented in the database, but no CalDAV connection or synchronization exists.

## Responsibilities

| Part               | Owns                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------- |
| `SyncEngine`       | Account locks, generations, persistence, retries, outbox processing, conflicts              |
| `SyncScheduler`    | When a pass runs, request coalescing, lifecycle gate                                        |
| `CalendarProvider` | Authentication, calendar discovery, paged sync, create, update, delete, inspection, cleanup |
| `ProviderResolver` | Selecting the adapter for a stored account; tests inject their own                          |

Transport types stay inside the adapter. `ProviderId` is the persisted and IPC identifier. `provider_authority` scopes subjects to a server (empty for Google), so equal user names on different servers do not collide. A provider catalog command reports availability and capabilities.

The engine resolves the stored provider and authority before it requests credentials. A mismatch between account and calendar source, or a provider without an adapter, is rejected before any authentication or request.

## Google sign-in and credentials

Connecting an account runs in the accounts module, not in the adapter, because it owns the browser consent flow and callback: Authorization Code with PKCE, random state, the system browser and a short-lived listener on `127.0.0.1`. The resulting access token is handed to the adapter once. Later authentication and refresh happen in the adapter, with refreshes serialized per account.

Credential identities contain account, provider, authority, subject and purpose. Google refresh tokens keep their original Keychain service, `app.yellowey.calendar:google`, keyed by subject, so existing users stay connected. Other identities get separate namespaces that include the account ID. Reconnecting rejects a different Google identity before replacing credentials.

Disconnecting holds the lifecycle gate while it checks for pending changes, revokes access, removes the credential and deletes the cached data. It never deletes remote calendars or events.

## When synchronization runs

At startup, after connecting an account, after a local change, on manual request, on window focus when the last success is older than 15 seconds, and by polling every 60 seconds in the foreground or 300 seconds in the background. Overlapping requests coalesce into one follow-up pass.

Navigating the calendar reads SQLite only and never starts a synchronization.

## Inbound changes

Google events are requested with `singleEvents=true`, so each instance of a recurring event is stored as its own event. Pages are written with provider IDs and ETags, and the cursor is saved after the last page. An expired cursor starts a full scan that retires stale cached events only after every page succeeded. Malformed data keeps the cache and blocks cursor advancement.

## Outbox

A local change and its outbox record commit in one transaction. Records use a versioned domain envelope (`StoredMutationV1`) that the adapter translates; records written as raw Google JSON by earlier versions are still replayed. Creation uses a stable event ID and checks for it before retrying an ambiguous insert.

Updates and deletes are sent only with the base ETag. Without one, the adapter inspects the remote event: an existing event becomes a conflict, and a confirmed absence completes a delete. A failed inspection is retried and never treated as a deletion.

## Failures

A failing calendar does not stop the others. Authentication and rate-limit failures stop the pass for that account. A 401 response refreshes the token once; only confirmed credential invalidity marks the account revoked. Backoff and provider retry instructions defer later work.

## Conflicts

A conflict stores the local and remote versions with their ETags. Resolution is offered for edit/edit, edit/remote deletion, local deletion/remote edit and deletion on both sides: keep the local version, use the remote version, or, when both exist, keep both. Each choice re-reads the remote event and compares ETags before changing anything. A choice that needs a remote write stays pending until the outbox confirms it, and can be retried.

## Limitations

- Recurring series cannot be edited through a provider.
- Conflict resolution has automated tests only; it has not been verified against a real Google account.
- Platforms without Google support report the provider as unavailable.
