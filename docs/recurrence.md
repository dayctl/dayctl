# Recurrence

The native layer stores recurring series for local calendars and expands them inside a requested time range. The application reads it through `list_event_range` only: no IPC command creates or edits a series, and the interface draws an occurrence read-only. See [frontend](frontend.md). Google calendars are unaffected and keep synchronizing expanded instances ([calendar providers](calendar-providers.md)).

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

Expansion walks from the series start, so old and sparse series cost more than their output suggests. Series are loaded and expanded on every query, without a cache. See [development](development.md#recurrence-benchmark) for the benchmark.

## Libraries

`rrule` generates candidate local times; Yellowey applies time zones, `COUNT`, `UNTIL`, exclusions and exceptions itself, because the library applies `COUNT` before skipping nonexistent times. `chrono-tz` embeds the IANA database, so zone rules change only with a dependency update.

## Interoperability

Nothing maps series to a provider yet. The intended correspondence is: series to Google recurring event or CalDAV `UID`; original position to `originalStartTime` or `RECURRENCE-ID`. A CalDAV resource can hold a series and its exceptions under one ETag, so writes there must preserve unrelated components. No iCalendar parser or serializer exists. Verify the model against real provider data before any provider writes series, and extend it with new migrations.
