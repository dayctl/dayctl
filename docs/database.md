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
- The database the application process owns (`Database::owning_process`) returns outbox operations left in `processing` by an earlier process to `pending` the first time it opens. A `Database` created with `Database::new` on the same file never does, so a second connection cannot take back an operation a running sync engine has claimed.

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

### Reminders

`create_event`, `create_event_series`, `update_event` and `update_recurring_event` take an optional `reminders` list beside the event, which is left out when it did not change. With `remindersOnly` an update stores the reminders and nothing else, so it raises no revision and queues nothing. Events are returned with `reminders`, and `remindersSynced` when they come from the provider.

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
- `title` is empty for an event a provider holds without one; only the UI shows a placeholder. The application requires a title for new and local events.
- All-day events use `start_date` / `end_date` (`YYYY-MM-DD`, end exclusive). Timed events use `starts_at` / `ends_at` (UTC, `YYYY-MM-DDTHH:MM:SS.sssZ`). A `CHECK` allows exactly one pair, with a timed end not before the start and an all-day end after it.
- `created_at`, `updated_at`: UTC, kept by the backend and not sent to the UI.

Further tables hold accounts, calendars, external event links, sync cursors, the outbox and conflicts ([calendar providers](calendar-providers.md)), and recurring series with their exceptions ([recurrence](recurrence.md)). `event_reminders` holds the reminders chosen in dayctl under the event, series or occurrence they belong to; `reminder_deliveries` and `reminder_state` record what was shown, and `calendar_default_reminders` the Google defaults ([reminders](notifications.md)). OAuth credentials are stored in Keychain, never in SQLite.

`calendar_groups` and `calendar_group_members` hold the groups made by the user; deleting a group removes only its membership. `account_permissions` records what an account allowed beyond events, `event_responses` holds [answers to invitations](calendar-providers.md#invitations) that were not sent, and `imported_events` the UIDs that [importing](import-export.md) has seen.

`tasks`, `task_lists`, `task_tags` and `task_time_blocks` hold [tasks](tasks.md). They refer to no calendar, account or outbox row.

`sync_outbox.progress` holds the saved state of a change that takes several requests. `series_masters` caches the recurring events behind imported instances; it can be emptied and is filled again by synchronization.

One process owns a data directory. It holds an operating system lock on `dayctl.lock` before the database, migrations, credentials or scheduler are touched, and a second instance exits. The lock is released when the process ends, however it ends. Each application identifier has its own directory and lock.

## Migrations

`PRAGMA user_version` holds the applied count. Each migration runs with its version bump in one immediate transaction. A newer version than the app knows is refused without writing. To change the schema, append a file to `MIGRATIONS`; never edit a released one or drop user data.

Notes on specific migrations:

| Migration      | Note                                                                                                                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0002`         | Creates the local `Personal` calendar and assigns every existing event to it.                                                                                                                                                         |
| `0003`, `0004` | Full-snapshot generations; recovery of interrupted outbound operations.                                                                                                                                                               |
| `0005`         | Some development databases reached version 4 before `is_default` existed, so it adds the column only when absent, then repairs the default while keeping an existing writable choice.                                                 |
| `0007`, `0008` | Conflict resolution state and an opaque revision that rejects stale choices.                                                                                                                                                          |
| `0009`         | Rebuilds `accounts` and `calendars` for provider identities. Foreign keys are off only during the rebuild, then restored and verified. IDs and data are kept.                                                                         |
| `0010`, `0011` | Recurrence tables. `0011` replaces the tables from `0010`, which no application command could write to.                                                                                                                               |
| `0012`         | Adds `event_series.revision` and the triggers that raise it when a series or one of its exceptions changes.                                                                                                                           |
| `0013`         | Schema recovery, see below.                                                                                                                                                                                                           |
| `0014`         | Data only. Events Google holds without a summary, saved earlier as `(No title)`, become untitled.                                                                                                                                     |
| `0015`         | Rebuilds `events` to allow empty titles and zero-length timed events, and replaces the U+001F marker of 0014 with an empty title. IDs, rows and indexes are kept.                                                                     |
| `0016`         | Adds `sync_outbox.progress` and the `series_masters` cache. Existing rows are unchanged.                                                                                                                                              |
| `0019`         | Adds the reminder tables and the triggers that empty them with their event, series or calendar. Existing rows are unchanged.                                                                                                          |
| `0020`         | Rebuilds `accounts` and `calendars` to accept the providers `outlook` and `ics`. Unknown providers, incomplete rows and a calendar whose source differs from its account are still refused. Every row, ID, index and trigger is kept. |
| `0021`         | Adds calendar groups, account permissions, unsent invitation answers and the UIDs of imported events. Existing rows are unchanged.                                                                                                    |
| `0022`         | Adds `calendars.position`, the order of calendars in the sidebar. It is empty until a calendar is moved. Existing rows are unchanged.                                                                                                 |
| `0023`         | Adds `task_lists`, `tasks`, `task_tags` and `task_time_blocks`. Existing tables and rows are unchanged.                                                                                                                               |

### Backup before an upgrade

Before the first pending migration runs on an existing database, `database/backup.rs` writes a copy through the SQLite backup API to `backups/dayctl-schema-<version>.sqlite3` beside the database. It includes committed data that is still in the write-ahead log. The copy has the file permissions of the database, is written under a temporary name and is renamed when complete. When it cannot be written, the upgrade does not start, the database stays unchanged and the UI reports `BACKUP_FAILED`.

To go back, quit dayctl, move `dayctl.sqlite3`, `-wal` and `-shm` away, copy the backup to `dayctl.sqlite3` and start the version that wrote it. Changes made after the upgrade are not in the backup.

### Schema recovery and validation

`user_version` counts applied migrations; it does not prove the schema. Some development databases advanced past `0006` and `0009` before those files reached their released form, so they have version 12 and the provider triggers but no `accounts.provider_authority` or `calendar_sync_state.failure_count`. Git shows no edit or renumbering of any committed migration, so the exact sequence cannot be proven from history.

Migrations `0009`, `0013`, `0015` and `0020` rebuild tables with foreign keys off. `PRAGMA foreign_key_check` runs inside their transaction, so a violation rolls back schema, rows and version, and the connection pragmas are restored on every path.

`0013` repairs only supported differences, inside its transaction, and otherwise fails the migration, leaving `user_version` unchanged:

- `accounts` without `provider_authority` is rebuilt with the same IDs and an empty authority. The table must match either the version 8 definition or the version 9 definition before the authority column, and every account must be a Google account.
- Missing `calendar_sync_state.last_attempt_at` and `failure_count` are added with their canonical type, nullability and default.
- Missing canonical indexes and triggers are recreated.
- An unknown table, view, index or trigger, or an altered index or trigger, is refused.

The canonical schema is not written out twice: `database/schema.rs` runs the migrations in an in-memory database and reads its tables, columns, foreign keys, indexes and triggers. Recovery always compares with version 13, so later migrations cannot change what it expects. After every startup migration the opened database is compared with the latest version. Definitions are compared token by token: layout, comments, identifier quoting and the case of bare words are ignored, quoted text is exact. Any difference, including an unknown object, refuses the database with `STORAGE_INCOMPATIBLE` before repositories or the scheduler use it, keeps the file unchanged and logs only object and column names. Each reference schema is built once per process.

### Verifying a database copy

```bash
DAYCTL_VERIFY_DATABASE=/path/to/copy.sqlite3 cargo test --manifest-path src-tauri/Cargo.toml --release verify_database_copy -- --ignored --nocapture
```

The test copies the file and its `-wal` into a temporary directory and runs the production migration and validation there. It reads the named file only, starts no scheduler and accesses no credentials. It prints the schema versions and timings, and any refusal reason. Quit dayctl before copying a database, and copy both files.

### Published migration history

`src-tauri/migrations/published.json` lists migrations in order with their SHA-256 and the release tag that publishes each. Release tags are the authority: every migration contained in any `vX.Y.Z` tag must be listed, unchanged, under the first tag that contains it. The script also pins the commit of `v0.1.8`, the newest published release when protection began, so a missing or moved tag fails.

`pnpm check:migrations`, part of `pnpm check` and CI, fails on a truncated, reordered or duplicated manifest, on a listed or released migration that was modified, removed or renumbered, and on reused or skipped numbers. Editing a released file and the manifest together still fails. Appending a migration passes. A change to the script itself is protected only by code review.

A new migration becomes protected like this: `pnpm release:prepare` records every unreleased migration under the new version; `pnpm release` refuses to build or tag a commit whose migrations are not all recorded; once the tag exists, its contents are permanent. Do not rewrite release tags. CI checks out full history and tags for this.

A database migrated by a newer build is rejected by older builds with `UNSUPPORTED_SCHEMA`; there is no downgrade other than restoring the [backup](#backup-before-an-upgrade). Builds with a different application identifier use a separate data directory ([development](development.md#development-data)), so development builds do not touch the installed application's database.

## Errors and validation

- Commands return `{ code, message }`: `INVALID_EVENT`, `INVALID_RANGE`, `EVENT_NOT_FOUND`, `UNSUPPORTED_SCHEMA`, `STORAGE_INCOMPATIBLE`, `STORAGE_FAILED`, and for recurring mutations `OCCURRENCE_INVALID` (malformed identity), `OCCURRENCE_STALE`, `RECURRENCE_PERMISSION` (calendar not owner or writer), `RECURRENCE_UNSUPPORTED` (non-local calendar or a change that cannot keep the recurrence semantics) and `EXCEPTIONS_ORPHANED` (changed occurrences would fall outside the series; `detail` carries the confirmation token to resend as `discardConfirmation`). Messages carry no SQL, paths or event content. Database initialization logs only its stage, migration number, SQLite category and extended code.
- A database that cannot be opened is left untouched. The UI shows the message with Try again.
- Rust validates all input again. `eventValidation.fixtures.json` is run by both TypeScript and Rust tests; add cases there when rules change.
- Mutations are queued in request order. The editor stays open with its draft until the write commits.

## Location, protection, backup

- `<app data directory>/dayctl.sqlite3` plus `-wal` and `-shm`. macOS: `~/Library/Application Support/app.dayctl.calendar/`. iOS: the app container's `Library/Application Support/app.dayctl.calendar/`.
- It survives restarts and updates that keep the bundle identifier. Deleting the iOS app deletes it.
- The database is not encrypted by dayctl. It relies on the OS sandbox and disk protection. The unsandboxed macOS build leaves it readable by other processes of the same user.
- The only backup dayctl makes is the one [before an upgrade](#backup-before-an-upgrade). There is no backup command. OS backups may include the file; restoring one has not been tested.

## Loading

- Calendar views read `list_event_range` for the visible window only. The frontend caches whole months per time zone ([frontend](frontend.md)); nothing in the interface expands recurrence.
- Rust expands series into virtual occurrences for each request, within the limits in [recurrence](recurrence.md). Occurrences are never stored or cached natively.
- Ordinary mutations update the cached ranges. A recurring mutation, a change notification and account or calendar changes invalidate every cached month, and responses that started before the invalidation are discarded.
- The Timeline, search and counts read `list_events` (ordinary events, loaded once), and the Timeline adds occurrences from the range cache. Rendering limits large collections first, because the Timeline renders every upcoming event.
