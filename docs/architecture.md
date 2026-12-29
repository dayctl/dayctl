# Architecture

dayctl uses Tauri 2 with a React and TypeScript frontend and a Rust backend. Rust manages storage, calendar synchronization, and credentials. Events are stored locally in SQLite and remain accessible without a network connection.

## Overview

```mermaid
flowchart TD
    UI["React and TypeScript"] --> REPO["Repository interfaces"]
    REPO --> IPC["Tauri IPC"]
    IPC --> CORE["Rust backend"]
    CORE --> DB[("SQLite")]
    CORE --> KEYCHAIN["macOS Keychain"]
    CORE --> SYNC["Sync engine"]
    SYNC --> GOOGLE["Google Calendar"]
    SYNC --> CALDAV["CalDAV"]
```

## Platforms

| Platform | Storage   | Google sync | Native menu and updater |
| -------- | --------- | ----------- | ----------------------- |
| macOS    | SQLite    | Yes         | Yes                     |
| iOS      | SQLite    | No          | No                      |
| Browser  | In-memory | No          | No                      |

macOS is the released platform. iOS and browser development use the same frontend with platform-specific adapters; neither is a public release. The website embeds the browser build as a [demo](development.md#browser-demo) with sample data.

## Directory map

```text
src/              React and TypeScript frontend
  app/            Layout, preferences, commands, keyboard handling
  features/       Calendar views, events, tasks, accounts, settings
  design-system/   Components, styles, design tokens
  shared/         Shared types and utilities
  platform/       Native adapters and IPC (tauri), their refusal in the demo (browser)
src-tauri/        Rust backend (see Native backend below)
  src/            database, events, tasks, recurrence, calendars, accounts, providers, sync
  migrations/     Numbered SQLite migrations
docs/             This documentation
scripts/          CI, release, Homebrew, license, theme/font and demo-data tooling
config/           Theme and font manifests
assets/           Branding and product screenshots
```

See [Frontend](frontend.md) and [Design system](design-system.md) for what each frontend directory contains in more detail.

## Frontend

| Directory              | Responsibility                                               |
| ---------------------- | ------------------------------------------------------------ |
| `src/app`              | Application layout, preferences, commands, keyboard handling |
| `src/features`         | Calendar views, events, tasks, accounts, settings            |
| `src/design-system`    | Components, styles, design tokens                            |
| `src/shared`           | Shared types and utilities                                   |
| `src/platform/tauri`   | Native platform adapters and IPC                             |
| `src/platform/browser` | Replacement for the native API in the browser demo           |

`src-tauri/src/system_appearance.rs` is the macOS appearance bridge. It reports the system accent and Reduce Transparency, emits `system-appearance-changed` when either changes, and applies the window theme and sidebar material. A transparent web view depends on a WebKit setting that has no public API, which is acceptable for direct downloads and Homebrew but not for the Mac App Store.

`src-tauri/src/interface_scale.rs` sets the page zoom of the calling web view, limited to 80 to 150 percent. The menu bar popover also scales its own size.

`src-tauri/src/settings_window.rs` creates the Settings window on request, focuses the existing one instead of opening another, does not save its geometry, and closes it with the calendar window. `src-tauri/src/menu_bar.rs` owns the menu bar item and its popover, and `src-tauri/src/reminders` schedules reminders without a window; see [Reminders and menu bar](notifications.md). All windows load the same bundle and have the same capabilities.

Features access data through repository interfaces. Native builds use Tauri repositories, while browser development and tests use in-memory implementations.

Production builds never fall back to in-memory storage when the database fails.

See [Frontend](frontend.md) and [Design system](design-system.md).

## Native backend

| Module       | Responsibility                                               |
| ------------ | ------------------------------------------------------------ |
| `database`   | SQLite connection, migrations, transactions                  |
| `events`     | Event persistence, validation, series editing, range queries |
| `tasks`      | Task persistence, validation and queries                     |
| `recurrence` | Recurrence expansion and time zone handling                  |
| `calendars`  | Local and external calendars                                 |
| `accounts`   | Authorization and credential storage                         |
| `providers`  | Calendar provider interfaces and adapters                    |
| `sync`       | Scheduling, outbox delivery, conflict resolution             |
| `reminders`  | Reminder scheduling, delivery and history                    |

The Rust backend owns data validation, persistence, synchronization, and access to native resources.

## IPC

The frontend communicates with Rust through named Tauri commands with typed arguments.

Rust validates every request. Commands do not accept arbitrary SQL, table names, or file paths. Two commands accept a URL: `connect_caldav` requires an HTTPS server address without user information, query or fragment, and `open_task_link` opens an HTTPS link only when it is in the notes of the given task. Errors return a structured `code` and `message` without exposing SQL, file paths, or event content.

Native events notify the frontend of data and synchronization changes:

- `dayctl://calendar-data-changed`
- `dayctl://sync-status-changed`
- `dayctl://reminders-changed`
- `dayctl://open-event`

## Storage

SQLite stores calendars, events, tasks, recurring series, account metadata, and pending synchronization changes. Application settings are stored separately as TOML in the user's configuration directory; `src-tauri/src/config` is the only code that reads or writes it, and it never holds credentials or event data. See [Configuration](configuration.md).

Numbered migrations run inside transactions. The native layer serializes database access through a single connection and releases the database lock before expanding recurrence rules.

Calendar views load events within a bounded date range. Search, Timeline, and calendar-wide counts use the full event list.

### Time values

- Timed events use UTC timestamps.
- All-day events use dates with an exclusive end.
- Recurring series distinguish floating, UTC, and zoned time.
- Date-only values, local times, and absolute timestamps remain separate types.

See [Database](database.md), [Tasks](tasks.md), [Recurrence](recurrence.md) and [Configuration](configuration.md).

## Synchronization

Google Calendar, CalDAV, Outlook and calendar subscriptions are the supported external providers. Outlook and subscriptions are read-only.

```mermaid
sequenceDiagram
    participant User
    participant SQLite
    participant Outbox
    participant SyncEngine as Sync engine
    participant Provider as Provider adapter
    participant Remote as Calendar service

    User->>SQLite: Edit event (one transaction)
    SQLite-->>Outbox: Record pending change (same transaction)
    Note over SQLite,Outbox: Local calendars stop here — no outbox record, nothing external to sync.
    SyncEngine->>Outbox: Pick up pending change
    SyncEngine->>Provider: Deliver through provider adapter
    Provider->>Remote: Conditional write (authentication, mapping)
    Remote-->>Provider: Success, or conflicting remote state
    Provider-->>SyncEngine: Result
    SyncEngine-->>Outbox: Clear on success, retry or flag conflict otherwise
```

Local edits commit to SQLite before synchronization, in the same transaction as the event change itself — this holds for local-only calendars too, which simply never produce an outbox record. Changes to externally synchronized calendars also create an outbox record in that same transaction, so the change and the intent to sync it can never disagree about whether they happened.

A native scheduler delivers pending changes. Provider adapters handle authentication, network requests, and event mapping. Conditional writes detect conflicting remote changes.

Synchronization runs under a per-account lock to prevent overlapping sync passes, conflict resolution, and account disconnection.

OAuth refresh tokens stay in macOS Keychain. Access tokens stay in native memory.

See [Calendar providers](calendar-providers.md), [Google Calendar](google-calendar.md) and [Outlook](outlook.md).

## Security

- The production WebView can access bundled resources and IPC only.
- Tauri capabilities restrict native permissions.
- Rust validates all data received from the frontend.
- OAuth tokens never enter frontend state, SQLite, or the outbox.
- Event and task titles, notes, descriptions, and locations never appear in logs. Subscription addresses are credentials and are never logged or stored outside the Keychain.
- Imported files are parsed in Rust with [size limits](import-export.md#limits).
- A development build refuses the storage of the released application.
- SQLite relies on operating system protection. dayctl does not encrypt the database.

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
| Notifications not allowed    | Show reminders in the calendar window.            |
| Reminder evaluation failure  | Try again after a minute.                         |

Application shutdown and update installation stop new writes and synchronization passes while active operations finish.

## Updates

```mermaid
flowchart LR
    CHECK["Check latest.json<br/>(every 30 minutes)"] --> KIND{"Patch, minor<br/>or major?"}
    KIND -->|Patch| AUTO["Download automatically"]
    KIND -->|Minor / major| ASK["Ask for approval"]
    ASK -->|Approved| DOWNLOAD["Download"]
    AUTO --> WAIT["Wait for Quit (Cmd+Q)"]
    DOWNLOAD --> WAIT
    WAIT --> INSTALL["Install and restart"]
```

`updateFailure.ts` tells failed signature checks, damaged packages, network failures and installation errors apart from the messages of the updater plugin; an unknown message stays unspecific. A release that finds settings from 0.2.7 or earlier and no recorded version treats its first launch as an upgrade.

`app/updates` owns this policy and state; `platform/tauri` owns the native updater resources and lifecycle commands. Installation waits for the app's own Quit action because Tao has no hook for other terminations — Dock Force Quit and system shutdown skip the update. See [Release](release.md#signing) for signing and distribution detail.

## Further reading

- [Development](development.md)
- [Frontend](frontend.md)
- [Design system](design-system.md)
- [Configuration](configuration.md)
- [Database](database.md)
- [Recurrence](recurrence.md)
- [Import and export](import-export.md)
- [Calendar providers](calendar-providers.md)
- [Google Calendar](google-calendar.md)
- [Reminders and menu bar](notifications.md)
- [Release](release.md)
