# Security

## Supported versions

Only the latest published release is supported. Update before reporting an issue that an upgrade might already fix.

## Reporting a vulnerability

Do not post vulnerability details in a public issue. Use GitHub's private vulnerability reporting on this repository if it is offered; otherwise open an issue that only asks for a private contact, and we'll follow up from there. There is no fixed response-time commitment.

## Data handling

- Events, calendars and recurring series are stored in a local SQLite database that dayctl does not encrypt. On macOS, other processes running as the same user can read it.
- Google and Microsoft OAuth refresh tokens, CalDAV server passwords and the addresses of calendar subscriptions are stored in macOS Keychain, not in SQLite or application preferences. Access tokens stay in native memory only.
- The application has no analytics or telemetry. Network access happens in the native layer, for Google Calendar, Microsoft Graph, CalDAV, calendar subscriptions, and update checks.
- Calendar subscriptions never connect to the local machine, and to a private network only after you confirm that address ([details](docs/calendar-providers.md#calendar-subscriptions)).
- Updates are verified with Tauri updater signatures. This is separate from, and does not imply, Apple code signing or notarization — see [Install](README.md#installation) for the current signing status.

## Development safety

- Never run automated tests against a real database, account, or calendar. Use the development application identifier and disposable test accounts ([development guide](docs/development.md)).
- Do not commit secrets, tokens, or credentials. OAuth client configuration is supplied locally; see [Google Calendar setup](docs/google-calendar.md).

The security boundaries are described in [architecture](docs/architecture.md#security).
