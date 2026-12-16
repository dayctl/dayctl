# Calendar providers

Synchronization is split between a provider-independent engine and one adapter per provider. Google Calendar is the only adapter. CalDAV accounts can be represented in the database, but only the [HTTP transport](#caldav-transport) exists: no CalDAV account can be connected or synchronized, and the provider is reported as unavailable.

## Responsibilities

| Part               | Owns                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------- |
| `SyncEngine`       | Account locks, generations, persistence, retries, outbox processing, conflicts              |
| `SyncScheduler`    | When a pass runs, request coalescing, lifecycle gate                                        |
| `CalendarProvider` | Authentication, calendar discovery, paged sync, create, update, delete, inspection, cleanup |
| `ProviderResolver` | Selecting the adapter for a stored account; tests inject their own                          |

Transport types stay inside the adapter. `ProviderId` is the persisted and IPC identifier. `provider_authority` scopes subjects to a server (empty for Google), so equal user names on different servers do not collide. A provider catalog command reports availability and capabilities.

The engine resolves the stored provider and authority before it requests credentials. A mismatch between account and calendar source, or a provider without an adapter, is rejected before any authentication or request.

## CalDAV transport

`providers/caldav` sends `OPTIONS`, `PROPFIND`, `REPORT`, `GET`, `PUT` and `DELETE` with HTTP Basic authentication. It parses no XML or iCalendar, stores no credentials and is not called by the application yet.

| Concern       | Contract                                                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Origin        | HTTPS only. Requests and resolved hrefs must match the scheme, host and port of the configured URL. Private addresses and custom ports work |
| Endpoint URL  | No user information, query or fragment. Hrefs may carry a query                                                                             |
| Redirects     | Never followed. The 3xx response and its `Location` header are returned                                                                     |
| Retries       | None. Every call is one request                                                                                                             |
| Writes        | `PUT` needs `If-None-Match: *` or `If-Match`; `DELETE` needs `If-Match`                                                                     |
| ETags         | Only a single, strong, quoted ETag of at most 1 KiB is accepted or reported as usable                                                       |
| Size and time | 4 MiB per request and response body; 10 seconds to connect, 30 seconds in total                                                             |
| Responses     | Status, headers and body are returned unchanged, including `207 Multi-Status` and error bodies                                              |
| `Retry-After` | Seconds or HTTP date, limited to 24 hours                                                                                                   |

Errors carry a category, a reason code, the status and the retry delay, never URLs, credentials or calendar content. The status-based category is a default: an adapter reads the response body first where WebDAV gives a status another meaning, such as an expired sync token. An incomplete or oversized successful response is an error that keeps the status, so a caller knows a write may have been applied.

Server certificates are verified against the bundled public root certificates. A server with a self-signed certificate or a private certificate authority is rejected, even if the operating system trusts it.

Discovery is limited to the configured origin. A server that refers to calendars on another host, for example through `/.well-known/caldav`, is not supported.

## Google sign-in and credentials

Connecting an account runs in the accounts module, not in the adapter, because it owns the browser consent flow and callback: Authorization Code with PKCE, random state, the system browser and a short-lived listener on `127.0.0.1`. The resulting access token is handed to the adapter once. Later authentication and refresh happen in the adapter, with refreshes serialized per account.

Credential identities contain account, provider, authority, subject and purpose. Google refresh tokens keep their original Keychain service, `app.yellowey.calendar:google`, keyed by subject, so existing users stay connected. A build with another application identifier uses that identifier instead and does not revoke grants. Other identities get separate namespaces that include the account ID. Reconnecting rejects a different Google identity before replacing credentials.

Disconnecting holds the lifecycle gate while it checks for pending changes, revokes access, removes the credential and deletes the cached data. It never deletes remote calendars or events.

## When synchronization runs

At startup, after connecting an account, after a local change, on manual request, on window focus when the last success is older than 15 seconds, and by polling every 60 seconds in the foreground or 300 seconds in the background. Overlapping requests coalesce into one follow-up pass.

Navigating the calendar reads SQLite only and never starts a synchronization.

## Inbound changes

Google events are requested with `singleEvents=true`, so each instance of a recurring event is stored as its own event and Google is the only expander. Pages start at 250 events; a page over the 4 MiB response limit is requested again with 50, 10 and 1. A repeated page token or more than 1000 pages ends the listing.

Pages are written with provider IDs and ETags, and the cursor is saved after the last page. An expired cursor starts a full scan that retires stale cached events only after every page succeeded. An event that cannot be read does not stop the others, but the listing then counts as incomplete: nothing is retired, the cursor is not saved, the calendar shows the reason and is read again with backoff.

Imported text is not held to the editor's limits and is never shortened. Titles and locations are accepted up to 16 KiB and descriptions up to 1 MiB. A timed event may end when it starts.

## Outbox

A local change and its outbox record commit in one transaction. Records use a versioned domain envelope (`StoredMutationV1`) that the adapter translates; records written as raw Google JSON by earlier versions are still replayed. Creation uses a stable event ID and marks the event with a private extended property, `yelloweyCreate`, holding that ID; other properties are untouched.

Changes to one event are sent in the order they were made. A send that succeeds moves changes queued on top of it to the ETag it produced, so editing or deleting while a change is still being sent does not conflict with itself. A later edit also resends a change that previously failed. A creation whose response was lost is reconciled on retry:

| Found under the ID                                   | Result                                               |
| ---------------------------------------------------- | ---------------------------------------------------- |
| Nothing                                              | The event is inserted.                               |
| Marked as ours, with the same content and recurrence | Adopted with its ETag.                               |
| Marked as ours and unchanged since the first attempt | Later local edits are applied.                       |
| Changed since, deleted, or not marked as ours        | Nothing is written; the creation becomes a conflict. |

The content of the first attempt is saved before it is sent, apart from later edits. Temporary failures retry with backoff; authentication failures keep the change queued until the account reconnects. Until a creation is confirmed, an inbound event with its ID is skipped instead of imported a second time.

An update or delete that the provider refuses (permission, missing event or invalid request) becomes a conflict instead of a silent difference between the calendars, unless the server already holds the intended content.

Updates and deletes are sent only with the base ETag. Without one, the adapter inspects the remote event: an existing event becomes a conflict, and a confirmed absence completes a delete. A failed inspection is retried and never treated as a deletion.

Only the properties that changed are sent, so changes made in Google to other properties are kept. Requests use `sendUpdates=none`.

## Recurring events

A synchronized instance keeps its series ID and original start, so the editor offers the same scopes as for local series. One event is an ordinary change to that instance. All events patches or deletes the recurring ("master") event.

The masters behind imported instances are cached in `series_masters`, so the editor can show and change the rule. A master is dropped when its instances change and fetched again after the listing, at most 25 per synchronization. A rule the editor cannot express in full (`BYSETPOS`, several rules, `RDATE`, `EXDATE` and similar) is shown but not offered for editing; title, description and location edits leave it untouched.

An existing event becomes a series by a `PATCH` of that event, so its ID and Google properties are kept. Removing a rule is not offered.

### Splitting a series

This and following events cannot be written atomically. The change is saved in `sync_outbox.progress` before the first write, then:

1. **Prepared:** the replacement series is inserted under an ID derived from the outbox record.
2. **Replaced:** later moved, edited and cancelled occurrences are carried to the replacement, matched by their day, and only then is the old rule ended.

Every step reads the current state first, so an interrupted change resumes without a second series or a repeated write. Between the steps Google holds both series. `RDATE` and `EXDATE` values are divided at the split, `COUNT` is reduced by the occurrences left behind and a timed `UNTIL` moves with a new start time. The old series, the replacement and the exceptions are checked again before each write. If someone else changed the old series, the replacement or the later exceptions, or deleted the old series, nothing more is written and the change becomes a conflict. Changes to the replacement's occurrences wait until the split is finished.

Google does not provide a transaction or collection revision covering a series master and its exception resources. A client can add or change an exception between the final exception read and a conditional master update. Yellowey therefore refuses “this and following” changes for Google calendars in this release. New and already queued changes remain visible as conflicts and do not write to Google. Single-occurrence edits and safe whole-series operations remain available. Existing exception checks also refuse a whole-series time or rule change when Google would drop those changes.

### Showing changes before they are sent

Queued series changes are applied when events are read; stored instances stay as Google sent them, so discarding a change restores them. A series that does not exist in Google yet is expanded by the local recurrence engine. Until Google accepts it, one occurrence or all of it can be edited or deleted, but not this and following events.

A change to one occurrence of such a series is queued separately and waits for the creation. It is then turned into an ordinary change of the instance Google created. An instance that no longer matches what the change started from becomes a conflict. While occurrence changes wait, an edit of the whole series is refused; deleting the series drops them. Keeping the local series in a conflict keeps them, using the Google version drops them, and the series cannot be kept as a copy.

Range queries, Search and the Timeline read the same projection, and each event reports whether its change is pending, syncing, failed or in conflict. Search lists occurrences of an unsent series from at most 366 days back, over 732 days. Series changes and instance changes of one series are sent in the order they were made, and a conflict on a series change holds them back.

## Events without a title

Google allows an event without a summary. It is imported as untitled, which is different from an event named `(No title)`. Editing other properties leaves the summary as it is. A title can be added, changed or cleared; new events still require one.

## Editing permissions

Only calendars with `owner` or `writer` access accept changes. Google also protects some events in those calendars: locked copies, birthdays, events from Gmail, and invitations from another organizer that guests cannot modify. Yellowey reports them as read-only, and the native layer refuses to update them; removing them from the calendar stays possible. Updates use `PATCH`, so Google fields that Yellowey does not manage are kept.

## Failures

The account shows how many changes failed, how many are only partly applied and how many may already be in Google. **Sync now** tries failed changes again; synchronization in the background does not.

A build without Google sign-in configuration cannot send or receive changes; accounts show that as their synchronization error, and local changes stay queued. A failing calendar does not stop the others. Authentication and rate-limit failures stop the pass for that account. A 401 response refreshes the token once. A refresh that Google rejects as invalid, issued to another client or made with a wrong client configuration marks the account revoked, so it is not retried until the user reconnects; network and server failures are retried. Reconnecting the same Google identity keeps its calendars, events and queued changes. Backoff and provider retry instructions defer later work.

## Conflicts

A conflict stores the local and remote versions with their ETags, and holds back every queued change to its event while it is open or failed. Other events keep synchronizing. A queued resolution releases only the event it sends: the original for keeping the local version, the new copy for keeping both.

Later local edits are kept. The local version offered for resolution is the event as it is now, and each edit changes the conflict revision, so a choice made before the edit is refused. Resolution is offered for edit/edit, edit/remote deletion, local deletion/remote edit and deletion on both sides: keep the local version, use the remote version, or, when both exist, keep both. Each choice re-reads the remote event and compares ETags before changing anything.

A conflicting series change keeps its scope. “Keep local” is unavailable for “this and following” changes because that operation is temporarily restricted. Using the remote version drops the remaining local change without undoing earlier writes. A series change cannot be kept as a separate copy. A choice that needs a remote write stays pending until the outbox confirms it, and can be retried.

## Limitations

- A repeat rule cannot be removed, and rules the editor cannot express can only be changed in Google Calendar.
- “This and following” Google operations are temporarily unavailable; Google offers no cross-resource precondition for exception changes.
- A series Google does not have yet cannot have single occurrences changed.
- Events cannot be moved between calendars.
- Creation recovery, conflict resolution and series changes have automated tests only; they have not been verified against a real Google account.
- Platforms without Google support report the provider as unavailable.
