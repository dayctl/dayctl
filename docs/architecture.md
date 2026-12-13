# Architecture

Yellowey is a desktop calendar built with Tauri 2. A React and TypeScript interface runs in the system WebView; a Rust layer owns storage, provider synchronization and credentials. The application works from a local SQLite database, so reading and editing events never waits for a network.

## Overview

```text
React UI (src)
   │  typed repositories
   ▼
platform/tauri ── IPC commands and events ──► Rust (src-tauri)
                                               ├── events, calendars ──► SQLite
                                               ├── accounts ───────────► macOS Keychain
                                               └── sync ─► providers ──► Google Calendar API
```

## Platforms

| Target              | Storage                | Google sync | Native menu and updater |
| ------------------- | ---------------------- | ----------- | ----------------------- |
| macOS               | SQLite                 | yes         | yes                     |
| iOS                 | SQLite                 | no          | no                      |
| Browser development | in memory, not durable | no          | no                      |

Platform APIs stay behind adapters in `src/platform/tauri` and conditional compilation in Rust. macOS is the released target.

## Frontend

`src/app` composes the application: layout, preferences, commands, keyboard and search. `src/features` holds the calendar, events, calendars, accounts and settings. `src/design-system` and `src/shared` are independent of features, and ESLint enforces that direction.

Data access goes through repository interfaces. A production build uses the Tauri implementation; browser development and tests use an in-memory one. Production never falls back to memory when storage fails. Details: [frontend](frontend.md) and [design system](design-system.md).

## IPC boundary

The WebView calls named Tauri commands with typed arguments. No command accepts SQL, table names, file paths or URLs. Rust validates all input again, and errors cross the boundary as `{ code, message }` without SQL, paths or event content. Native code reports changes to the interface through events, such as `yellowey://calendar-data-changed` and `yellowey://sync-status-changed`.

## Native domain

| Module       | Responsibility                                          |
| ------------ | ------------------------------------------------------- |
| `database`   | Connection, migrations, transactions                    |
| `events`     | Event and series persistence, validation, range queries |
| `recurrence` | Recurrence rules and time zones, without I/O            |
| `calendars`  | Local and external calendar records                     |
| `accounts`   | Authorization and credential storage                    |
| `providers`  | Provider contract and adapters                          |
| `sync`       | Scheduling, outbox delivery, conflicts                  |

## Persistence and retrieval

Events are stored in SQLite through numbered, transactional migrations. The calendar loads events by date range: `list_event_range` returns the ordinary events and the expanded recurring occurrences overlapping a bounded window, for an explicit viewer time zone. It reads SQLite only and never starts a synchronization, so it works offline. The native layer reads the data under the database lock, releases it, and expands recurrence afterwards. The Timeline, search and calendar-wide counts still use the whole event list (`list_events`). `create_event_series` creates a recurring series in a local calendar from a typed recurrence configuration: Rust validates it, builds the canonical rule and writes the series in one transaction. `update_recurring_event` and `delete_recurring_event` change one occurrence, this and following occurrences (a transactional series split) or the whole series; see [recurrence](recurrence.md). See [database](database.md), [frontend](frontend.md) and [recurrence](recurrence.md).

### A local edit

1. The editor validates the draft and calls the event repository.
2. The command validates again and writes inside a transaction, adding an outbox record for an external calendar.
3. The stored record returns to the interface, which updates its collection without reloading.
4. The scheduler delivers queued changes. Remote results that alter local data emit a change event, and the interface reloads.

### Time values

Date-only values, local wall-clock times and absolute timestamps are separate types that never convert implicitly. Timed events are stored in UTC; all-day events are stored as dates with an exclusive end. Recurring series additionally distinguish floating, UTC and zoned time.

## Concurrency

Database work runs off the UI thread on one connection behind a mutex, so writes are serialized. One scheduler owns synchronization, and the engine locks each account so a pass, a conflict resolution and a disconnect do not interleave.

## Synchronization and credentials

A local change commits to SQLite together with an outbox record, then a single native scheduler delivers it. The sync engine owns policy and persistence; a provider adapter owns authentication, transport and event mapping. Conditional writes detect concurrent remote edits, which become conflicts that the user resolves.

Google Calendar is the only synchronizing provider. OAuth refresh tokens live in macOS Keychain and access tokens in native memory. Neither reaches the WebView, SQLite or the outbox. See [calendar providers](calendar-providers.md) and [Google configuration](google-calendar.md).

## Security boundaries

- The Content Security Policy allows only bundled resources and IPC. The WebView makes no network requests.
- Interface fonts are bundled assets served from the application origin; they need no capability or filesystem access.
- Tauri capabilities grant the minimum window, event and updater permissions.
- Launch at login and window restoration are application commands with a single boolean argument; they add no plugin permissions and accept no paths.
- Event titles, descriptions and locations are never logged.
- The database is not encrypted by Yellowey; it relies on operating system protection.

## Failure handling

- A database that cannot be opened, or that is newer than the application, is left untouched and the interface offers a retry.
- A failed migration rolls back completely.
- A failed save keeps the editor draft.
- A synchronization failure keeps cached events and queued changes. Cursors advance only after a complete, valid result.
- Update installation and shutdown close a native lifecycle gate: new writes and sync passes are refused while active work drains.

## Further reading

- [Development](development.md): toolchain, checks, file size exceptions
- [Release](release.md): changelog, signing, publishing, updates
- [Database](database.md), [calendar providers](calendar-providers.md), [recurrence](recurrence.md)
