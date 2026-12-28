# Recurrence

The native layer stores recurring series for local calendars and expands them inside a requested time range. The application reads it through `list_event_range`, creates a series through `create_event_series` and changes or deletes occurrences through `update_recurring_event` and `delete_recurring_event`. See [frontend](frontend.md). Google calendars keep synchronizing expanded instances; their series are changed through the provider ([calendar providers](calendar-providers.md#recurring-events)).

Expansion reads SQLite and computes in memory. It never touches the network.

## Time kinds

| Kind     | Meaning                                   | Stored `starts`        | `time_zone` |
| -------- | ----------------------------------------- | ---------------------- | ----------- |
| Date     | Whole days, end exclusive                 | `2025-03-29`           | none        |
| Floating | The same wall-clock time for every viewer | `2025-03-29T09:00:00`  | none        |
| UTC      | Fixed instant                             | `2025-03-29T09:00:00Z` | none        |
| Zoned    | Wall-clock time in an IANA zone           | `2025-03-29T09:00:00`  | zone name   |

Duration is stored in days for Date and in seconds otherwise. A series and each modified occurrence carry their own kind, so floating values follow the viewer's zone and an occurrence can be moved into another zone.

## Storage

`event_series` holds the calendar, text fields, schedule, `RRULE`, and `RDATE`/`EXDATE` lists. `event_exceptions` is keyed by series and original position; a row without a schedule cancels that occurrence, and a row with one replaces its text and time. Occurrences are never materialized, and series do not use `events` rows. Deleting a series or calendar cascades to its exceptions.

## Identity

An occurrence is identified by `<series id>/<original position>`, where the position is the local start the rule produced (`YYYYMMDD` or `YYYYMMDDTHHMMSS`). Moving or editing an occurrence does not change its identity.

## Supported rules

`FREQ` of `DAILY`, `WEEKLY`, `MONTHLY` or `YEARLY` with `INTERVAL` (up to 1000), `COUNT` (up to 100000) or `UNTIL`, `WKST`, `BYDAY`, `BYMONTHDAY`, `BYYEARDAY`, `BYWEEKNO`, `BYMONTH` and `BYSETPOS`, plus `RDATE` and `EXDATE`.

These rules are valid and can be stored, but expansion reports them as unsupported because the result could not be guaranteed:

- sub-daily frequencies, `BYHOUR`, `BYMINUTE`, `BYSECOND`
- `BYSETPOS` with `FREQ=WEEKLY`
- `BYWEEKNO` without `BYDAY`

Malformed rules are rejected on write. So is a series whose start is not the first instance of its rule, which RFC 5545 leaves undefined.

## Local time and offset changes

Following RFC 5545 sections 3.3.5 and 3.3.10:

- A generated local time that does not exist (spring forward) is skipped and does not count toward `COUNT`.
- An explicit value that does not exist (`DTSTART`, `RDATE`, a moved occurrence) is read with the offset before the gap, so it moves forward.
- A repeated local time (fall back) means its first instant.
- `UNTIL` is inclusive. It is a date for Date series, local time for floating series and UTC for UTC and zoned series.
- `EXDATE` wins over the rule and `RDATE`; duplicates count once.

## Exceptions

An exception must name an occurrence of its series, at most once. Expansion rejects duplicates, positions outside the recurrence set and invalid replacement schedules. Changing a series schedule is refused if it would orphan an exception or change the time kind or zone under existing ones. Only local calendars accept series writes.

## Creating a series

The editor sends a `RecurrenceConfig` and the event; it never builds or parses an RRULE. Rust validates the configuration against the start date and builds the canonical rule, then `events::series::create` writes the event and its recurrence in one transaction, so a failure leaves nothing behind. Only local calendars with owner or writer access accept it.

`RecurrenceConfig` (camelCase, unknown fields refused):

- `frequency`: `daily`, `weekly`, `monthly` or `yearly`.
- `interval`: 1 to 999.
- `weekdays`: weekly only, full lower-case names. Empty means the start weekday.
- `monthly`: monthly only. `{ kind: "dayOfMonth" }` repeats on the start day; `{ kind: "weekdayPosition", position }` uses 1 to 4 or -1 (last) and must match the start date.
- `end`: `never`, `onDate` (a date on or after the start, through the end of that local day) or `afterCount` (1 to 999).

Yearly repeats follow the start date. Custom BYSETPOS patterns, several weekday positions and sub-daily frequencies are not offered. Range results add `recurrence` to an occurrence only when its series rule is exactly one Rust would generate from a configuration and it has no extra or excluded dates; the frontend describes only those series and shows "Repeating event" for the rest.

## Range query

The window is half-open and has an explicit viewer zone, which places Date and floating values. An item is returned when its effective time overlaps the window, so a moved occurrence appears only where it now is, and a cancelled one never. Items are ordered by start, then identifier.

The result has two lists. `failed` names each series that could not be expanded, with a reason: invalid, unsupported or limit exceeded. `items` is complete only when `failed` is empty; a caller must show that results are partial otherwise. An empty `items` with an empty `failed` means nothing is scheduled. A database error or too many items from series fails the whole query. Over IPC the query is local-only, validates its input again, and reads the database under the lock before expanding without it.

## Limits

| Limit                                    | Value  |
| ---------------------------------------- | ------ |
| Window length in days                    | 732    |
| Occurrences per query                    | 5,000  |
| Rule periods from the series start       | 99,000 |
| `RDATE`, `EXDATE` or exceptions per list | 1,000  |

Callers can lower these values but not raise them. Exceeding one is an error, never a shortened result.

A period is one day, week, month or year multiplied by `INTERVAL`. The `rrule` crate stops after 100,000 internal loop iterations and its set iterator reports that stop as a normal end. Each iteration advances at most one period, so refusing windows more than 99,000 periods from the series start guarantees the internal stop cannot occur before the window is covered. Daily series therefore expand about 271 years from their start.

## Cost

Expansion walks from the series start, so old and sparse series cost more than their output suggests. Series are loaded and expanded on every query, without a cache. See [development](development.md#benchmarks) for the benchmark.

## Libraries

`rrule` generates candidate local times; dayctl applies time zones, `COUNT`, `UNTIL`, exclusions and exceptions itself, because the library applies `COUNT` before skipping nonexistent times. `chrono-tz` embeds the IANA database, so zone rules change only with a dependency update.

## Interoperability

Local series are not sent to a provider. Google series stay in Google and are stored as their instances ([calendar providers](calendar-providers.md#recurring-events)); the engine here only previews Google series that have not been sent yet. Google “this and following” writes are temporarily disabled because the API cannot condition a master write on the exception collection revision. CalDAV series are expanded by the engine here and stored as instances. The iCalendar codec maps a series to `UID` and an original position to `RECURRENCE-ID`, and preserves unrelated components, because a CalDAV resource holds a series and its exceptions under one ETag ([CalDAV](calendar-providers.md#caldav)).

## Changing and deleting

Every mutation names the series, the original position of the occurrence and a scope. Rust loads the series, checks that the calendar is local with owner or writer access, parses the position and requires it to be a current member of the recurrence (not cancelled), then writes in one transaction. Nothing is inferred from the effective start, so an occurrence moved to another day is still addressed by its original position.

- **This event** writes or replaces one exception row (one per position, so repeated edits never duplicate). Deleting writes a cancelling exception. A single occurrence cannot change the repeat pattern or switch between all-day and timed.
- **All events** shifts the series by the difference between the new start and the occurrence's effective start, moving the recurrence-set dates and the exception positions with it, and keeps the exceptions. A new `RecurrenceConfig` rebuilds the rule against the new schedule. Exceptions the new recurrence no longer produces are refused as `EXCEPTIONS_ORPHANED` until the request carries the confirmation token for exactly that request (see [database](database.md#orphaned-exceptions)). Deleting removes the series and, by cascade, its exceptions.
- **This and following events** splits at the original position. The original series keeps everything before it: its `COUNT` becomes the number of rule instances generated before the position (a rule without a termination gets a count too), earlier `RDATE`/`EXDATE` values stay and its exceptions from the position on are deleted. A new series holds the selected occurrence and everything after it, with the remaining count (`COUNT - instances before`, by recurrence semantics rather than visible items), the same `UNTIL`, or no termination, plus the later exceptions shifted with it. Equivalence holds by construction, never by comparing a finite window: the tail keeps the original rule with the remaining count, or the same `UNTIL` re-expressed as the same local date in the tail's time of day, and the position that starts it is always a member, so interval phase, weekdays and days of the month are preserved. This is only done for rules built from `FREQ`, `INTERVAL`, `COUNT`, `UNTIL`, `WKST`, `BYDAY`, `BYMONTHDAY` and `BYMONTH`; a rule with other parts (for example `BYSETPOS` or `BYYEARDAY`) is refused as `RECURRENCE_UNSUPPORTED` instead of being approximated. The first occurrence is an in-place edit of the whole series; a repeated split of the same position is refused as stale, because every mutation must present the current revision. Deleting truncates the original series the same way and removes only the exceptions from the position on.

The development preview in the browser (`memorySeriesMutations.ts`) is a bounded approximation for the interface and is never used by the application.
