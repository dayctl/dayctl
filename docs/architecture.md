# Architecture

Yellowey uses Tauri 2 with a React and TypeScript frontend and a Rust backend. Rust manages storage, calendar synchronization, and credentials. Events are stored locally in SQLite and remain accessible without a network connection.

## Overview

```text
React / TypeScript
        │
Repository interfaces
        │
Tauri IPC
        │
Rust backend
        ├── Events and calendars ── SQLite
        ├── Accounts ────────────── macOS Keychain
        └── Sync engine ─────────── Google Calendar API
```

## Platforms

| Platform | Storage   | Google sync | Native menu and updater |
| -------- | --------- | ----------- | ----------------------- |
| macOS    | SQLite    | Yes         | Yes                     |
| iOS      | SQLite    | No          | No                      |
| Browser  | In-memory | No          | No                      |

macOS is the released platform. iOS and browser development use the same frontend with platform-specific adapters.

## Frontend

| Directory            | Responsibility                                               |
| -------------------- | ------------------------------------------------------------ |
| `src/app`            | Application layout, preferences, commands, keyboard handling |
| `src/features`       | Calendar views, events, accounts, settings                   |
| `src/design-system`  | Components, styles, design tokens                            |
| `src/shared`         | Shared types and utilities                                   |
| `src/platform/tauri` | Native platform adapters and IPC                             |

Features access data through repository interfaces. Native builds use Tauri repositories, while browser development and tests use in-memory implementations.

Production builds never fall back to in-memory storage when the database fails.

See [Frontend](frontend.md) and [Design system](design-system.md).

## Native backend

| Module       | Responsibility                                               |
| ------------ | ------------------------------------------------------------ |
| `database`   | SQLite connection, migrations, transactions                  |
| `events`     | Event persistence, validation, series editing, range queries |
| `recurrence` | Recurrence expansion and time zone handling                  |
| `calendars`  | Local and external calendars                                 |
| `accounts`   | Authorization and credential storage                         |
| `providers`  | Calendar provider interfaces and adapters                    |
| `sync`       | Scheduling, outbox delivery, conflict resolution             |

The Rust backend owns data validation, persistence, synchronization, and access to native resources.

## IPC

The frontend communicates with Rust through named Tauri commands with typed arguments.

Rust validates every request. Commands do not accept arbitrary SQL, table names, file paths, or URLs. Errors return a structured `code` and `message` without exposing SQL, file paths, or event content.

Native events notify the frontend of data and synchronization changes:

- `yellowey://calendar-data-changed`
- `yellowey://sync-status-changed`

## Storage

SQLite stores calendars, events, recurring series, account metadata, and pending synchronization changes.

Numbered migrations run inside transactions. The native layer serializes database access through a single connection and releases the database lock before expanding recurrence rules.

Calendar views load events within a bounded date range. Search, Timeline, and calendar-wide counts use the full event list.

### Time values

- Timed events use UTC timestamps.
- All-day events use dates with an exclusive end.
- Recurring series distinguish floating, UTC, and zoned time.
- Date-only values, local times, and absolute timestamps remain separate types.

See [Database](database.md) and [Recurrence](recurrence.md).

## Synchronization

Google Calendar is the currently supported external provider.

```text
Local edit
    │
SQLite transaction
    ├── Event change
    └── Outbox record
            │
        Sync engine
            │
        Provider adapter
            │
        Google Calendar
```

Local edits commit to SQLite before synchronization. Changes to external calendars also create an outbox record in the same transaction.

A native scheduler delivers pending changes. Provider adapters handle authentication, network requests, and event mapping. Conditional writes detect conflicting remote changes.

Synchronization runs under a per-account lock to prevent overlapping sync passes, conflict resolution, and account disconnection.

OAuth refresh tokens stay in macOS Keychain. Access tokens stay in native memory.

See [Calendar providers](calendar-providers.md) and [Google Calendar](google-calendar.md).

## Security

- The production WebView can access bundled resources and IPC only.
- Tauri capabilities restrict native permissions.
- Rust validates all data received from the frontend.
- OAuth tokens never enter frontend state, SQLite, or the outbox.
- Event titles, descriptions, and locations never appear in logs.
- SQLite relies on operating system protection. Yellowey does not encrypt the database.

See [Security](../SECURITY.md).

## Failure handling

| Failure                      | Behavior                                          |
| ---------------------------- | ------------------------------------------------- |
| Database unavailable         | Preserve existing data and offer a retry.         |
| Unsupported database version | Refuse to open the database without modifying it. |
| Failed migration             | Roll back the transaction.                        |
| Failed event save            | Preserve the editor draft.                        |
| Synchronization failure      | Retain cached events and pending changes.         |
| Incomplete synchronization   | Keep the previous synchronization cursor.         |
| Remote edit conflict         | Require conflict resolution before proceeding.    |

Application shutdown and update installation stop new writes and synchronization passes while active operations finish.

## Further reading

- [Development](development.md)
- [Frontend](frontend.md)
- [Design system](design-system.md)
- [Database](database.md)
- [Recurrence](recurrence.md)
- [Calendar providers](calendar-providers.md)
- [Google Calendar](google-calendar.md)
- [Release](release.md)
