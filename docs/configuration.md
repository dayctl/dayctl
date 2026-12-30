# Configuration

Every dayctl setting is stored in one TOML file you can read, edit and keep in a dotfile repository. The file lists only the settings you changed; everything else follows the defaults.

| Path                                    | Contents                                           |
| --------------------------------------- | -------------------------------------------------- |
| `~/.config/dayctl/dayctl.toml`          | The configuration file                             |
| `~/.config/dayctl/dayctl.toml.bak`      | The last file that parsed                          |
| `~/.config/dayctl/dayctl.toml.previous` | The file as it was before the last import or reset |

Development builds use `dayctl-dev` instead of the `dayctl` directory.

`XDG_CONFIG_HOME` replaces `~/.config` when it holds an absolute path. The file may be a symbolic link; dayctl writes to its target.

## Ownership

The file is the only source of truth for settings in the native application. Settings, the command palette and the command line write to it. It is read on startup, when the window regains focus and every two seconds while the window is visible. The calendar and Settings windows pass changes to each other directly, so both show a change before the file is read again.

- A key that is not in the file has its default value. Removing a line resets that setting.
- `layout.preset` supplies the defaults for the settings it covers. A key written next to it wins over the preset.
- Choosing the default value in Settings removes the key. No file is created until a setting differs from its default.
- Changes are written immediately and one at a time, so quick successive changes and changes from several windows are all kept. Only the affected keys are rewritten.
- Comments, key order and keys dayctl does not know are preserved. When a key is removed, a comment on the same line goes with it and a comment above it stays.
- Writes go to a temporary file that is renamed into place, so an interrupted write cannot truncate the file.

Window geometry, sidebar width, the open panel, the last used view and the selected date are runtime state and are not stored here. Browser storage holds a copy of the settings for the first frame; the file replaces it as soon as it is read. Browser development builds have no file and use that storage alone.

## Invalid files and values

A file that does not parse is never overwritten. dayctl reports the parser message in Settings, keeps using the last file that parsed, and holds changes made in the meantime. They are saved once the file is fixed, even if the Settings window was closed, and are lost if dayctl quits first. Settings and the calendar both say that changes are not saved.

An unsupported value affects only its own key, which falls back to the default. Settings lists each one with the accepted values and a button that removes it. Unknown keys are ignored and kept, except inside `calendar.visible_hours`, `keyboard.keymap`, `aliases` and `keybindings`, where they are listed as unsupported but still kept.

## Migration

The first launch with file support copies settings from earlier versions into the file, once. Keys already in the file win. Only values that differ from the defaults are written. The old copy is left in place.

`schema_version` is the file format version, currently 2. A file from a newer version is still read, with a notice.

The version also selects the defaults for keys a file does not name. Version 2 uses the defaults listed below. A version 1 file, or a file without a version, keeps the earlier defaults, so an existing setup does not change: the workspace preset, the theme accent, the last used view, and Vim mode, the cell cursor, the status bar, week numbers, the scheduled time, activity indicators and the Timeline section all on. dayctl never raises the version of an existing file. To adopt the new defaults, set `schema_version = 2` or use Reset.

## Keys

```toml
schema_version = 2

[appearance]
mode = "dark"
accent = "#3B82F6"

[calendar.visible_hours]
full_day = false
start = 7
end = 21

[keyboard.keymap.vim]
"calendar.nextDay" = ["l", "Mod+j"]
```

| Key                               | Values                                                                    | Default           |
| --------------------------------- | ------------------------------------------------------------------------- | ----------------- |
| `general.advanced_settings`       | true or false                                                             | false             |
| `general.restore_session`         | true or false                                                             | false             |
| `general.restore_window`          | true or false                                                             | false             |
| `general.time_format`             | 24h or 12h                                                                | `"24h"`           |
| `general.date_format`             | a supported date format                                                   | `"DD.MM.YYYY"`    |
| `general.automatic_patch_updates` | true or false                                                             | true              |
| `general.show_whats_new`          | true or false                                                             | true              |
| `appearance.mode`                 | system, light or dark                                                     | `"system"`        |
| `appearance.light_theme`          | an installed theme id                                                     | `"default"`       |
| `appearance.dark_theme`           | an installed theme id                                                     | `"default"`       |
| `appearance.accent`               | automatic, system, theme or a #RRGGBB color                               | `"automatic"`     |
| `appearance.app_icon`             | yellow, black or white                                                    | `"yellow"`        |
| `appearance.sidebar_material`     | automatic, solid or translucent                                           | `"automatic"`     |
| `appearance.colored_icons`        | true or false                                                             | true              |
| `appearance.interface_scale`      | 80, 90, 100, 110, 120, 125 or 150                                         | 100               |
| `appearance.density`              | compact, comfortable or spacious                                          | `"comfortable"`   |
| `appearance.radius`               | 0, 2, 4, 6, 8 or 12                                                       | 6                 |
| `typography.interface_family`     | an installed font id                                                      | `"system"`        |
| `typography.interface_size`       | 12 to 15                                                                  | 13                |
| `typography.calendar_family`      | an installed font id                                                      | `"system"`        |
| `typography.calendar_size`        | 10 to 14                                                                  | 12                |
| `layout.startup_workspace`        | calendar, tasks or last                                                   | `"calendar"`      |
| `layout.preset`                   | workspace, essential, focus or classic                                    | `"essential"`     |
| `layout.sidebar_position`         | left or right                                                             | `"left"`          |
| `layout.workspace_order`          | a list with calendar and tasks                                            | calendar, tasks   |
| `layout.task_sidebar_sections`    | a list of { id, visible } with views, lists or tags                       | all visible       |
| `layout.sidebar_sections`         | a list of { id, visible } with miniCalendar, timeline, calendars or tasks | timeline hidden   |
| `layout.toolbar_visible`          | true or false                                                             | true              |
| `layout.context_panel_visible`    | true or false                                                             | false             |
| `layout.statusbar_visible`        | true or false                                                             | false             |
| `layout.scheduled_time_visible`   | true or false                                                             | false             |
| `layout.activity_indicators`      | true or false                                                             | false             |
| `calendar.default_view`           | day, 2 to 6, week, month or last                                          | `"week"`          |
| `calendar.week_start`             | monday or sunday                                                          | `"monday"`        |
| `calendar.visible_hours`          | whole hours, with start before end                                        | full day, 6 to 24 |
| `calendar.scroll_snap`            | true or false                                                             | false             |
| `calendar.pinch`                  | time-grid or semantic                                                     | `"time-grid"`     |
| `calendar.show_week_numbers`      | true or false                                                             | false             |
| `calendar.show_grid_lines`        | true or false                                                             | true              |
| `events.style`                    | soft, solid, outline, minimal or classic                                  | `"soft"`          |
| `events.dim_past`                 | true or false                                                             | true              |
| `events.default_duration`         | 15, 30, 60, 90 or 120                                                     | 60                |
| `events.repeating_drag`           | ask or occurrence                                                         | `"ask"`           |
| `events.drag_haptics`             | true or false                                                             | false             |
| `events.drag_tilt`                | true or false                                                             | true              |
| `events.drag_sensitivity`         | low, standard or high                                                     | `"standard"`      |
| `events.long_press_drag`          | true or false                                                             | false             |
| `events.snap_interval`            | 5, 10, 15 or 30                                                           | 15                |
| `tasks.default_view`              | inbox, today, upcoming, anytime, someday or last                          | `"today"`         |
| `tasks.default_list`              | inbox or the id of a list                                                 | `"inbox"`         |
| `tasks.layout`                    | list, details or planning                                                 | `"list"`          |
| `tasks.content_width`             | comfortable, wide or full                                                 | `"comfortable"`   |
| `tasks.grouping`                  | schedule, list, priority or none                                          | `"schedule"`      |
| `tasks.sorting`                   | manual, due, scheduled, priority, title or created                        | `"manual"`        |
| `tasks.row_details`               | a list with schedule, due, estimate, subtasks, tags or list               | all               |
| `tasks.block_style`               | outline or filled                                                         | `"outline"`       |
| `tasks.default_block_duration`    | 15, 30, 60, 90 or 120                                                     | 30                |
| `tasks.show_time_blocks`          | true or false                                                             | true              |
| `tasks.show_due_dates`            | true or false                                                             | true              |
| `notifications.native`            | true or false                                                             | true              |
| `notifications.in_app`            | true or false                                                             | true              |
| `notifications.sound`             | true or false                                                             | true              |
| `notifications.default_reminders` | up to 8 [lead times](notifications.md#reminder-data) in minutes           | `[10]`            |
| `notifications.all_day_reminders` | the same, counted from midnight                                           | `[]`              |
| `notifications.synced_reminders`  | true or false                                                             | true              |
| `notifications.snooze`            | 5, 10, 15, 30 or 60                                                       | 10                |
| `notifications.missed`            | notify or history                                                         | `"notify"`        |
| `notifications.show_details`      | true or false                                                             | true              |
| `notifications.history_days`      | 0, 1, 7 or 30                                                             | 7                 |
| `notifications.background`        | true or false                                                             | false             |
| `menu_bar.visible`                | true or false                                                             | false             |
| `menu_bar.countdown`              | true or false                                                             | false             |
| `motion.mode`                     | off, subtle, balanced or playful                                          | `"balanced"`      |
| `keyboard.vim`                    | true or false                                                             | false             |
| `keyboard.cursor_visible`         | true or false                                                             | false             |
| `keyboard.shortcut_hints`         | true or false                                                             | true              |
| `keyboard.keymap`                 | a list of valid shortcuts for a known command                             | none              |
| `aliases`                         | a table of names and the commands they run                                | none              |
| `keybindings`                     | a table of shortcuts and the commands they run                            | none              |

`src/app/configuration/configurationSchema.ts` is the one list of keys. Adding a preference there adds it to reading, writing, validation and reset.

## Aliases and keybindings

```toml
[aliases]
w = "view week"
gm = "goto next monday"

[keybindings]
"cmd+shift+t" = "goto today"
"cmd+shift+s" = "sync"
```

Both tables run [command line commands](keyboard-shortcuts.md#command-line) and nothing else. They cannot start programs or scripts. Both apply as soon as the file is saved.

An alias is one word. It may stand for another alias, and words typed after it are added to the command. It cannot replace a built-in command with a different one.

A shortcut is a key with any of `cmd`, `ctrl`, `alt` (`option`) and `shift`, or a sequence of keys separated by spaces when the Vim keymap is on. Outside macOS, `cmd` and `ctrl` are the same modifier. `keyboard.keymap` changes the shortcut of a built-in action; `keybindings` adds a shortcut for a command with its argument, and applies to both keymaps.

A shortcut that is already used, starts or continues another sequence, or is reserved by the system is not applied, and neither is an alias that refers to itself or an entry whose command is unknown. Settings and `:config validate` name each one with the reason. The other entries keep working, and the file is not changed.

## Secrets

Accounts, tokens, passwords and calendar data never appear in this file. Credentials stay in the Keychain and events stay in SQLite.

## From the application

Settings → Configuration shows the file path and offers Open, Show in Finder, Reload, Import, Export and Reset. The page appears when Advanced settings is on. Open uses the default text editor. Import and Reset ask first, and Reset leaves Advanced settings on. Export saves a copy to the Downloads folder. Import and Reset keep the replaced file as `dayctl.toml.previous`. The `:config` [commands](keyboard-shortcuts.md#command-line) do the same from the command line, except Import and Reset.
