# Import and export

Import and export run in the native layer, in `src-tauri/src/transfer`. The interface passes the file and shows what the native layer found in it.

## Import

A file is chosen in the setup dialog or dropped on the window. Nothing is written until the preview is confirmed.

| Format             | Content                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------- |
| iCalendar (`.ics`) | Events, repeating events, changed and cancelled occurrences, time zones                 |
| CSV                | One event per row. Columns are recognized by their heading and can be assigned manually |
| Excel (`.xlsx`)    | The first sheet, read like a CSV file                                                   |

The preview compares every event with the target calendar:

- An event with the same UID as one in the calendar, or one imported into it before, is **already added** and is skipped. Existing events are never changed.
- An event with the same title and time is **the same**. It is added only when the user asks for it.
- Everything else is new.

Importing into a synchronized calendar needs a separate confirmation, because the events are uploaded. Guests are not imported and nobody is notified. Series with changed occurrences or extra dates can only be imported into a local calendar.

A time zone defined in the file is replaced by the named zone it stands for after comparing their offsets. A repeating event whose zone cannot be identified is skipped and listed.

### Limits

| Limit          | Value                |
| -------------- | -------------------- |
| File           | 16 MB                |
| Unpacked Excel | 48 MB, 2,000 entries |
| Events         | 20,000               |
| Columns        | 64                   |

Only one file is open at a time, in memory. Closing the dialog discards it.

## Export

The calendar menu and the command `export` write a file to the Downloads folder and show it in Finder. An existing file is never replaced.

- iCalendar keeps UIDs, time zones, repeat rules and changed occurrences, so importing the file again adds nothing twice. Guests are left out.
- CSV has one row per event. Values that a spreadsheet would run as a formula are prefixed with an apostrophe, which is removed again on import.

Changes that are not synchronized yet and events that cannot be written are counted and reported after the export.
