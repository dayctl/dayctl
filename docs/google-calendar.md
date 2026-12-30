# Google Calendar configuration

Google account connection is optional. Local calendars work without Google credentials. Google OAuth credentials are native build configuration and never enter Vite environment variables, SQLite, preferences, or webview state.

## Configure Google Cloud

1. Create a Google Cloud project owned by dayctl's maintainer.
2. Enable Google Calendar API.
3. Configure Google Auth Platform branding, audience, support contact, and privacy policy.
4. Choose External audience for public users. Add developer test accounts while the app remains in Testing.
5. Add only `openid`, `https://www.googleapis.com/auth/userinfo.email` (Google may report it as `email`), `https://www.googleapis.com/auth/calendar.events`, and `https://www.googleapis.com/auth/calendar.calendarlist.readonly`. For [renaming and sharing](#calendar-names-and-sharing) also add `https://www.googleapis.com/auth/calendar.acls`, `https://www.googleapis.com/auth/calendar.calendars` and `https://www.googleapis.com/auth/calendar.calendarlist`.
6. Create an OAuth client with application type **Desktop app**.
7. Keep its client ID separate from user credentials. Desktop clients are public clients. The optional client secret can be distributed and is not a security boundary.

Google requires OAuth verification for public apps that use sensitive scopes. dayctl's verification status is not confirmed here, so do not describe the app as verified or approved until Google completes its review. API quota and account limits remain controlled by the Google Cloud project.

## Development build

Set native compile-time variables before launching Tauri:

```bash
GOOGLE_OAUTH_CLIENT_ID="<desktop-client-id>" pnpm tauri dev
```

`GOOGLE_OAUTH_CLIENT_SECRET` is sent with the code exchange and every refresh when it is set. Google's [desktop app guide](https://developers.google.com/identity/protocols/oauth2/native-app) lists it as optional and also requires PKCE, but does not say that PKCE replaces it. If sign-in reports that Google rejected the OAuth client, set the secret of the Desktop client. Changing the client ID or secret requires every account to reconnect. Do not put either value in `.env`, `VITE_*`, frontend code, or source control. Rebuild the native app after changing configuration. Builds without a client ID show Google connection as unavailable.

## Production distribution

Production builds are made on the release Mac. They read the client ID from the GitHub Actions variable `GOOGLE_OAUTH_CLIENT_ID` and the client secret from Keychain ([release](release.md#credentials)), and fail when either is missing. The secret is part of every published application; its secrecy does not protect a public desktop client. Do not disable the current secret in the Google Cloud console: installed versions use it.

Public users use dayctl's configured client and must not create their own Google Cloud projects. While the consent screen is in Testing, Google documents that test-user authorizations expire after seven days, including refresh tokens. Move to the appropriate production audience and complete verification before public release.

## Consent screen branding

In the Google Cloud console, under Google Auth Platform, the application name is `dayctl`, the home page `https://dayctl.github.io/web/` and the privacy policy `https://dayctl.github.io/web/privacy/`. Keep the logo, support email, developer contact and authorized domains current. Google may require brand verification after the name, logo or addresses change.

The app links to the privacy policy in Settings → About, before Google sign-in and where it asks for the sharing permissions. Change those notices and the policy together with any change to scopes or data handling.

## Supported operations

Authorization, synchronization, conflicts and disconnection are described in [calendar providers](calendar-providers.md).

| Operation                         | Support                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------- |
| Create, edit, delete events       | In owner and writer calendars, also while offline.                                          |
| Create a repeating event          | Daily, weekly, monthly, yearly, intervals, weekdays, end date or count.                     |
| Change one instance               | Edit, move, resize, delete.                                                                 |
| Change all events                 | Text, time of day and rule; the date stays. Delete.                                         |
| Change this and following events  | Temporarily unavailable while concurrent exception changes cannot be protected safely.      |
| Change how a series repeats       | For all events, when the editor can express the rule.                                       |
| Make an existing event repeat     | Keeps the event and its Google properties.                                                  |
| Remove a repeat rule              | Not available.                                                                              |
| Reminders                         | Pop-up reminders are shown. Changes stay [on this Mac](notifications.md#reminder-data).     |
| Move an event to another calendar | [Within one account](#moving-events-between-calendars), for ordinary events without guests. |

Repeating events created or changed while offline are shown as they will be and marked as waiting. Single occurrences of a series that has not reached Google yet can be edited and deleted. Cases that would lose changes to single occurrences are refused before anything is written ([calendar providers](calendar-providers.md#recurring-events)). Attendees are not notified of changes made in dayctl. Answering invitations and sharing let the user choose ([invitations](calendar-providers.md#invitations)).

Google offers no revision that covers a series master and its exceptions, so dayctl refuses new and queued “this and following” Google changes ([why](calendar-providers.md#splitting-a-series)). The local change stays in the outbox and is shown as a conflict. The user can keep the current Google version or leave the conflict open. Single-occurrence edits and conditional whole-series changes still work.

Disconnecting does not revoke authorization held by other devices, and when offline the app reports that revocation was not confirmed. SQLite is not encrypted by dayctl; Keychain protects only the refresh credential.

## Test instances

The application identifier selects both the data directory and the Keychain service. Development builds use their own ([development data](development.md#development-data)), and disconnecting in them does not revoke the Google grant.

Separate local storage and Keychain namespaces do not isolate changes to the remote account. The test build shares the Google account and, unless configured otherwise, the OAuth client with the released application, and its writes reach the same Google calendars. Use a dedicated Google test account with its own calendars for any test that creates, edits or deletes events, and a separate OAuth client if revoking the test grant must not affect the released application.

## Diagnostics

A failed provider operation prints one line, `[dayctl] {…}`, with the provider, operation, stage, reason, HTTP status, retry decision, attempt, scope and a local or hashed reference. It never contains event content, addresses or tokens. The same reason code is stored as the calendar's last error.

| Reason                                                                                                                                  | Meaning                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `invalid_json`, `response_too_large`                                                                                                    | A response could not be read, also at the smallest page.    |
| `missing_event_id`, `missing_start`, `missing_end`, `invalid_timestamp`, `invalid_date_range`, `provider_content_limit`                 | Some events were not imported. The rest were.               |
| `invalid_page_token`, `pagination_limit`, `missing_sync_cursor`, `cursor_expired`                                                       | The listing was incomplete; it is read again.               |
| `credential_rejected`, `permission_denied`, `rate_limited`, `not_found`, `conflict`, `server_error`, `network_error`, `invalid_request` | Google or the connection refused the operation.             |
| `series_has_exceptions`, `unsupported_recurrence`                                                                                       | A series change was not made; it is reported as a conflict. |
| `remote_changed`                                                                                                                        | Google holds a newer change; it is reported as a conflict.  |

## References

- [OAuth 2.0 for Desktop Apps](https://developers.google.com/identity/protocols/oauth2/native-app)
- [Google Calendar API scopes](https://developers.google.com/workspace/calendar/api/auth)
- [Configure OAuth consent and choose scopes](https://developers.google.com/workspace/guides/configure-oauth-consent)
- [Google Calendar incremental synchronization](https://developers.google.com/workspace/calendar/api/guides/sync)
- [Google Calendar event insertion and client IDs](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert)
- [Google Calendar recurring event instances](https://developers.google.com/workspace/calendar/api/v3/reference/events/instances)
- [Manage OAuth app audience and test users](https://support.google.com/cloud/answer/15549945)

## Calendar names and sharing

Google keeps two names: the calendar's own `summary`, shared with everyone it is shared with, and the `summaryOverride` in each user's calendar list. The app shows `summaryOverride` when it is set, otherwise `summary`.

A calendar missing from a complete calendar list follows [lost access](calendar-providers.md#lost-access).

Calendar names are refreshed at startup, on **Sync now** and otherwise at most every five minutes while synchronizing, using one calendar-list request per account and no event synchronization.

Signing in asks only for events and the calendar list. Renaming a calendar and managing who has access need three more permissions, which dayctl requests when the user opens **Sharing** for a calendar they own. An account that never does this keeps its narrower grant and is not asked to reconnect. With the permission, an owner renames the calendar for everyone and other users change only their own name for it. Without it, the edit dialog changes the display color, and a rename queued by an earlier version returns to the last confirmed name and is shown as not accepted.

## Moving events between calendars

An event moves to another calendar of the same Google account through `events.move` with `sendUpdates=none`, queued in the outbox as a `move` mutation after any pending edits. The event keeps its Google ID, so a retry or an ambiguous response is safe: a missing source with the event present in the destination counts as success, and the source is never deleted separately. The local event changes calendar only when Google confirms; until then it stays in its source calendar. Waiting edits are retargeted after the move is verified and retain their original revision baseline until the provider confirms or reconciliation safely rebases them. Events with guests, recurring events and occurrences, events that are not ordinary events (for example out-of-office), events still being created, and moves to read-only calendars or other accounts are refused with an explanation. Moves between accounts or providers are not implemented.

A move Google refuses is marked failed, never turned into a data conflict; Sync now retries failed operations. Before every move request the event is read from Google. Present only in the destination, the move is complete. Present in the source and changed since the last sync while local edits are queued, or gone from both calendars, it remains unresolved until it can be verified; no source event is deleted separately. A different event under the same ID, or a destination that is no longer writable, fails the move so another calendar can be chosen. Previously blocked moves are checked automatically during synchronization and recovered when source or destination identity, account ownership, permissions and remote state can be verified. Keeping the local version of a changed event moves it and then sends the edits. While a move is pending, the event details name the destination, and syncing either calendar neither raises a conflict nor imports a second copy, identity being the Google event ID together with its nonempty `iCalUID`.
