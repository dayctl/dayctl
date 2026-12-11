# Database

SQLite is the local store and the only read model of the application.

## Ownership

```text
App → EventRepository (features/events/repositories)
        ├── platform/tauri/tauriEventRepository → IPC → src-tauri/src/events → SQLite
        └── memoryEventRepository (browser development and tests only)
```

- `App` picks the repository. A production build always uses the native one; nothing falls back to memory when storage fails.
- Rust (`src-tauri/src/database`, `src-tauri/src/events`) owns the file, SQL, migrations and transactions. No command accepts SQL, table names or paths.
- Dependency: `rusqlite` with `bundled` SQLite and default features off, so every platform runs the same SQLite and no JavaScript SQL layer exists. `uuid` creates version 4 IDs; `time` parses and normalizes timestamps.
- One connection behind a mutex, opened on first use, used from `spawn_blocking`. `foreign_keys` on, 5 s busy timeout, WAL journal with `synchronous=FULL`, so each commit syncs the log before it is reported. `fullfsync` is not enabled: on macOS a sync does not flush the drive cache, so a power loss or system crash can still lose the most recent commits. An application crash does not.

## Repository and commands

| Repository                | Command                  | Result           |
| ------------------------- | ------------------------ | ---------------- |
| `list()`                  | `list_events`            | all events       |
| `listRange(range)`        | `list_event_range`       | range result     |
| `create(input)`           | `create_event`           | stored record    |
| `createSeries(input)`     | `create_event_series`    | series identity  |
| `updateOccurrence(input)` | `update_recurring_event` | mutation outcome |
| `deleteOccurrence(input)` | `delete_recurring_event` | mutation outcome |
| `update(id, input)`       | `update_event`           | stored record    |
| `delete(id)`              | `delete_event`           | nothing          |

### Reading

- `list_event_range` takes `{ startDate, endDate, timeZone }`: date-only values (`endDate` exclusive) and an IANA zone. It validates them against the limits in [recurrence](recurrence.md) and answers `INVALID_RANGE` when refused.
- It returns `items` (an `event` and, for an expanded occurrence, `occurrence` with `id`, `seriesId`, `originalStart`, `modified` and, when Rust can describe the series, `recurrence`) and `failed` (series that could not be expanded, with a kind and message).
- `list_events` returns ordinary events only. It never contains series or occurrences and stays for the Timeline, search and counts.

### Creating a series

`create_event_series` takes `{ calendarId, title, location?, description?, allDay, startsAt, endsAt, timeZone, recurrence }` and returns `{ seriesId, calendarId }`. Timed values are instants converted to local wall-clock time in `timeZone`, so a series keeps its wall-clock time across offset changes; all-day values are dates with an exclusive end. A refused request answers `INVALID_EVENT` and writes nothing.

### Changing and deleting occurrences

- `update_recurring_event` takes `{ seriesId, originalStart, expectedRevision, scope, event, timeZone, recurrence?, discardConfirmation? }`; `delete_recurring_event` takes `{ seriesId, originalStart, expectedRevision, scope }`.
- `scope` is `occurrence`, `following` or `series`. `originalStart` is the recurrence position of the occurrence, never its effective start.
- Both return `{ seriesId, createdSeriesId?, deleted, removedExceptions, revision, originalStart }`. `revision` and `originalStart` describe the selected occurrence in the resulting series (empty after a deletion), so a client can keep editing. Semantics are in [recurrence](recurrence.md).
- `update_event` and `delete_event` refuse series and occurrence ids and never touch series masters or exceptions.

### Stale requests

Each series has an opaque `revision` (a counter in `event_series.revision`). Triggers raise it on every update of the series row and on every insert, update or delete of one of its exceptions, so the token covers the whole definition and cannot return to an earlier value. `list_event_range` puts it on every occurrence (`occurrence.revision`) and every mutation sends it back as `expectedRevision`.

Each mutation runs in one immediate transaction on the single connection. Rust reloads the series and compares the revision before anything else; a mismatch, a missing series or a position that is no longer a current, uncancelled member answers `OCCURRENCE_STALE` and writes nothing. A repeated split, a repeated cancellation, a concurrent edit of the same series or an exception changed in between are all refused. A malformed token is `OCCURRENCE_INVALID`.

### Orphaned exceptions

When a change would leave changed or cancelled occurrences outside the new recurrence, the request answers `EXCEPTIONS_ORPHANED` with `detail` set to a confirmation token and writes nothing. The token is derived from the exact request (series, original position, expected revision, scope, event, time zone, recurrence) and the positions that would be removed. Resending with `discardConfirmation` set to that token proceeds; any other change to the request, or to the series, produces a different token or `OCCURRENCE_STALE`, so consent is never reused for another operation.

There is no read-by-ID: nothing needs it. `update` replaces the whole event, so move and resize send the original snapshot with a new range through the same call, and Undo sends the snapshot back. Gesture previews stay outside the event collection.

## Schema

`src-tauri/migrations` is the authoritative definition. `events` is a `STRICT` table:

- `id` UUID primary key, `calendar_id`, `title`, `all_day`, `location`, `description`.
- All-day events use `start_date` / `end_date` (`YYYY-MM-DD`, end exclusive). Timed events use `starts_at` / `ends_at` (UTC, `YYYY-MM-DDTHH:MM:SS.sssZ`). A `CHECK` allows exactly one pair, with end after start.
- `created_at`, `updated_at`: UTC, kept by the backend and not sent to the UI.

Further tables hold accounts, calendars, external event links, sync cursors, the outbox and conflicts ([calendar providers](calendar-providers.md)), and recurring series with their exceptions ([recurrence](recurrence.md)). OAuth credentials are stored in Keychain, never in SQLite.

## Migrations

`PRAGMA user_version` holds the applied count. Each migration runs with its version bump in one immediate transaction. A newer version than the app knows is refused without writing. To change the schema, append a file to `MIGRATIONS`; never edit a released one or drop user data.

Notes on specific migrations:

| Migration      | Note                                                                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0002`         | Creates the local `Personal` calendar and assigns every existing event to it.                                                                                                         |
| `0003`, `0004` | Full-snapshot generations; recovery of interrupted outbound operations.                                                                                                               |
| `0005`         | Some development databases reached version 4 before `is_default` existed, so it adds the column only when absent, then repairs the default while keeping an existing writable choice. |
| `0007`, `0008` | Conflict resolution state and an opaque revision that rejects stale choices.                                                                                                          |
| `0009`         | Rebuilds `accounts` and `calendars` for provider identities. Foreign keys are off only during the rebuild, then restored and verified. IDs and data are kept.                         |
| `0010`, `0011` | Recurrence tables. `0011` replaces the tables from `0010`, which no application command could write to.                                                                               |
| `0012`         | Adds `event_series.revision` and the triggers that raise it when a series or one of its exceptions changes.                                                                           |

A database migrated by a newer build is rejected by older builds with `UNSUPPORTED_SCHEMA`. Development and installed builds share one data directory.

## Errors and validation

- Commands return `{ code, message }`: `INVALID_EVENT`, `INVALID_RANGE`, `EVENT_NOT_FOUND`, `UNSUPPORTED_SCHEMA`, `STORAGE_FAILED`, and for recurring mutations `OCCURRENCE_INVALID` (malformed identity), `OCCURRENCE_STALE`, `RECURRENCE_PERMISSION` (calendar not owner or writer), `RECURRENCE_UNSUPPORTED` (non-local calendar or a change that cannot keep the recurrence semantics) and `EXCEPTIONS_ORPHANED` (changed occurrences would fall outside the series; `detail` carries the confirmation token to resend as `discardConfirmation`). Messages carry no SQL, paths or event content. Database initialization logs only its stage, migration number, SQLite category and extended code.
- A database that cannot be opened is left untouched. The UI shows the message with Try again.
- Rust validates all input again. `eventValidation.fixtures.json` is run by both TypeScript and Rust tests; add cases there when rules change.
- Mutations are queued in request order. The editor stays open with its draft until the write commits.

## Location, protection, backup

- `<app data directory>/yellowey.sqlite3` plus `-wal` and `-shm`. macOS: `~/Library/Application Support/app.yellowey.calendar/`. iOS: the app container's `Library/Application Support/app.yellowey.calendar/`.
- It survives restarts and updates that keep the bundle identifier. Deleting the iOS app deletes it.
- The database is not encrypted by Yellowey. It relies on the OS sandbox and disk protection. The unsandboxed macOS build leaves it readable by other processes of the same user.
- There is no export or backup feature. OS backups may include the file; restore has not been tested.

## Loading

- Calendar views read `list_event_range` for the visible window only. The frontend caches whole months per time zone ([frontend](frontend.md)); nothing in the interface expands recurrence.
- Rust expands series into virtual occurrences for each request, within the limits in [recurrence](recurrence.md). Occurrences are never stored or cached natively.
- Ordinary mutations update the cached ranges. A recurring mutation, a change notification and account or calendar changes invalidate every cached month, and responses that started before the invalidation are discarded.
- The Timeline, search and counts read `list_events` (ordinary events, loaded once), and the Timeline adds occurrences from the range cache. A release build on Apple Silicon lists 10,000 ordinary events in about 6 ms. Rendering limits large collections first, because the Timeline renders every upcoming event.
