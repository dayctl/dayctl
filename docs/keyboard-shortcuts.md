# Keyboard shortcuts

dayctl ships two keymaps, chosen in Settings → Keyboard: **Standard** (the default) and **Vim**. Both are fully customizable and searchable from the same screen; anything below is the shipped default, not a fixed binding. `Mod` is `⌘` on macOS.

This reference is written from the same binding registry the app uses (`src/app/keyboard/keybindings.ts`, `keymapDefaults.ts`), not generated from it automatically — if you change a shortcut in Settings, that's what takes effect, not this file.

## Navigation

| Action                                        | Standard                            | Vim        |
| --------------------------------------------- | ----------------------------------- | ---------- |
| Previous / next day                           | `←` / `→`                           | `h` / `l`  |
| Previous / next time slot (or week, in Month) | `↑` / `↓`                           | `k` / `j`  |
| Previous / next period                        | `Page Up` / `Page Down`             | `[` / `]`  |
| Previous / next month                         | `Shift+Page Up` / `Shift+Page Down` | `H` / `L`  |
| Start / end of month                          | —                                   | `gg` / `G` |
| First / last time slot of the day             | `Home` / `End`                      | `0` / `$`  |
| Today                                         | `Mod+T`                             | `t`        |

Vim motions accept a count prefix (e.g. `3l`, `2]`) on countable motions.

## Calendar views

| View              | Standard    | Vim         |
| ----------------- | ----------- | ----------- |
| Day               | `Mod+Alt+1` | `d`         |
| Week              | `Mod+Alt+2` | `w`         |
| Month             | `Mod+Alt+3` | `m`         |
| Custom N-day view | —           | `g` + digit |

## Events

| Action                                       | Standard               | Vim                 |
| -------------------------------------------- | ---------------------- | ------------------- |
| New event at the cursor                      | `Mod+N`                | `a`                 |
| Open selected event, or create at the cursor | `Enter`                | `Enter`             |
| Edit selected event                          | `Mod+E`                | `e`                 |
| Delete selected event                        | `Delete` / `Backspace` | `x`                 |
| Copy selected event                          | `Mod+C`                | `y`                 |
| Paste at the cursor                          | `Mod+V`                | `p`                 |
| Undo the last reschedule                     | `Mod+Z`                | `u`                 |
| Find a visible event                         | `Mod+F`                | `f`                 |
| Next / previous event (event focus)          | `Tab` / `Shift+Tab`    | `Tab` / `Shift+Tab` |

## Selection

| Action                       | Vim            |
| ---------------------------- | -------------- |
| Select a time range          | `v`            |
| Select whole days            | `V`            |
| New event from the selection | `a` or `Enter` |

Selection (Visual / Visual Line) is Vim-only; Standard mode has no modal selection.

## Tasks

| Action                            | Standard                    | Vim                 |
| --------------------------------- | --------------------------- | ------------------- |
| Open Tasks                        | `Mod+2`                     | `Mod+2`             |
| New task in Inbox, from anywhere  | `Mod+Shift+N`               | `Mod+Shift+N`       |
| Next / previous task              | `↓` / `↑`                   | `j` / `k`           |
| First / last task                 | `Home` / `End`              | `gg` / `G`          |
| Show / hide subtasks              | `→` / `←`                   | `l` / `h`           |
| Extend the selection              | `Shift+↓` / `Shift+↑`       | `v`, then `j` / `k` |
| Select all                        | `Mod+A`                     | `V`                 |
| New task / new subtask            | `Mod+N` / `Mod+Shift+Enter` | `a` / `A`           |
| Open details / edit the title     | `Enter` / `Mod+E`           | `Enter` / `e`       |
| Toggle the details panel          | `Mod+I`                     | `i`                 |
| Complete or reopen                | `Space`                     | `Space`             |
| Delete                            | `Delete` / `Backspace`      | `x`                 |
| Duplicate                         | `Mod+D`                     | `yy`                |
| Move to a list                    | `Mod+Shift+L`               | `m`                 |
| Move up / down                    | `Alt+↑` / `Alt+↓`           | `K` / `J`           |
| Priority: none, low, medium, high | `0` `1` `2` `3`             | `p0` `p1` `p2` `p3` |
| Set the due date                  | `Mod+Shift+D`               | `d`                 |
| Schedule for a date or time       | `Mod+Shift+S`               | `s`                 |
| Schedule for today                | `Mod+T`                     | `t`                 |
| Move to Someday                   | `Mod+Shift+O`               | `S`                 |
| Add or remove a tag               | `Mod+Shift+T`               | `T`                 |
| Filter the view                   | `Mod+F`                     | `f`                 |
| Next / previous view or list      | `Page Down` / `Page Up`     | `]` / `[`           |
| Inbox, Today, Upcoming            | `Mod+Alt+1`, `2`, `3`       | `gi`, `gt`, `gu`    |
| Anytime, Someday, Completed       | `Mod+Alt+4`, `5`, `6`       | `ga`, `gs`, `gc`    |
| Undo                              | `Mod+Z`                     | `u`                 |

Display, in Vim: `oo` sorts, `og` groups and `ol` changes the layout.

In the calendar:

| Action                                         | Standard      | Vim     |
| ---------------------------------------------- | ------------- | ------- |
| Place a chosen task at the cursor or selection | `Mod+Shift+S` | `s`     |
| Move the selected time block with the cursor   | `Mod+Shift+P` | `P`     |
| Go to the tasks in the sidebar                 | `Mod+Shift+T` | `gt`    |
| Complete the task of a time block              | `Space`       | `Space` |
| Remove a time block, keep the task             | `Delete`      | `x`     |

`Mod+Shift+P` or Vim `P` also works on a task in Tasks. While a task is being placed, the cursor keys move it, `Alt+↓` / `Alt+↑` or Vim `J` / `K` change its length, `Enter` places it and `Escape` cancels. In the sidebar, the arrow keys or `j` / `k` move, `Enter` opens, `Space` completes and `s` starts placing.

## Moving between regions

| Action                                   | Standard         | Vim              |
| ---------------------------------------- | ---------------- | ---------------- |
| Calendar / Tasks / Settings              | `Mod+1` `2` `,`  | `Mod+1` `2` `,`  |
| Next workspace                           |                  | `gw`             |
| Next / previous region                   | `F6` `Shift+F6`  | `F6` `Shift+F6`  |
| Tasks: Views, Lists, Tags                |                  | `gv` `gl` `g#`   |
| Tasks: details                           |                  | `gd`             |
| Tasks: search tags                       |                  | `g/`             |
| Calendar: small calendar                 |                  | `gm`             |
| Calendar: Timeline, Calendars            |                  | `gl` `gc`        |
| Move in a section                        | `↓` `↑`          | `j` `k` `gg` `G` |
| Open the row / return to the main region | `Enter` `Escape` | `Enter` `Escape` |

In Tasks, Vim `h` and `l` also go to the region on the left and right once there are no subtasks to close or open. In the calendar `h` `j` `k` `l` always belong to the grid. After a prefix such as `g`, the status bar lists the keys that can follow. Actions without a Standard shortcut can be given one in Settings → Keyboard.

## Search, palette and command line

| Action                  | Shortcut                     |
| ----------------------- | ---------------------------- |
| Search events and tasks | `Mod+Shift+F`                |
| Command palette         | `Mod+K`                      |
| Command line            | `Mod+Shift+K`, `:` in Vim    |
| Keyboard shortcuts help | `F1`, `Mod+/`, or `?` in Vim |

The palette does not open while an event is being edited or another dialog is open. It also accepts a prefix: `>` for commands, `@` for calendars and `#` for settings. A date such as `next friday` offers to go there. See [Command line](#command-line) for the command syntax.

## Settings and interface

| Action                                          | Shortcut                       |
| ----------------------------------------------- | ------------------------------ |
| Open Settings                                   | `Mod+,`                        |
| Move a focused calendar or group in the sidebar | `Alt+↑` / `Alt+↓`              |
| Toggle the sidebar                              | `Mod+B` (Standard) / `b` (Vim) |
| Increase / decrease the interface scale         | `Mod+=` / `Mod+-`              |
| Reset the interface scale                       | `Mod+0`                        |
| Cancel / close                                  | `Escape`                       |

In Settings, the arrow keys or Vim `j` / `k` move through the pages, `Enter` opens one, and `→` or `l` opens it and goes to its first control.

The interface scale shortcuts work in the desktop app, also in the Settings window. In a browser they keep their usual meaning. When you assign one of these keys to another command, that command gets it.

Settings → Keyboard lets you search, filter to customized/unassigned/conflicting bindings, and reset the keymap. Standard bindings with no modifier only act while the calendar workspace has focus.

[Configuration](configuration.md#aliases-and-keybindings) describes shortcuts that run a command with an argument.

## Command line

The command line works in both keymaps. Tab completes, the arrow keys choose a suggestion, Up on an empty line recalls earlier commands, Enter runs and Escape cancels. History lasts until dayctl quits. Put a name that contains spaces in quotes when more words follow: `:calendar hide "Team calendar"`. Any unambiguous beginning of a calendar name is enough. An event command without a selected event explains what is missing.

`<…>` is required and `[…]` is optional.

| Command                                                              | Action                                                                |
| -------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `:today`, `:next`, `:prev` (`:previous`)                             | Go to today or by one period                                          |
| `:goto <date>` (`:go`), `:tomorrow`, `:yesterday`                    | Go to a [date](#dates)                                                |
| `:view <day, week, month or 2 to 6>`, `:day`, `:week`, `:month`      | Change the view                                                       |
| `:new [date] [time] [title] [@calendar]`                             | Open a new event with these values                                    |
| `:find [words]` (`:search`)                                          | Search events and tasks                                               |
| `:open`, `:edit`, `:duplicate`, `:copy`, `:paste`                    | Act on the selected event                                             |
| `:move <date>` (`:reschedule`)                                       | Move the selected event to a date or time, a task due date to a date  |
| `:calendar move <calendar>`                                          | Move the selected event to another calendar                           |
| `:delete`                                                            | Delete the selected event after the usual confirmation                |
| `:undo`                                                              | Undo the last reschedule                                              |
| `:tasks [view or list]`                                              | Open Tasks                                                            |
| `:task new [title]`, `:task inbox <title>`, `:task subtask`          | Create a task                                                         |
| `:task open`, `edit`, `done`, `duplicate`, `delete`, `undo`          | Act on the selected task                                              |
| `:task due <date or none>`                                           | Set the due date                                                      |
| `:task schedule <date, time or none>`, `:task someday`               | Plan the task                                                         |
| `:task move <list>`, `:task tag <tag>`, `:task priority <level>`     | Organize the task                                                     |
| `:task estimate <duration or none>`                                  | Set an estimate such as `45m`                                         |
| `:task plan`                                                         | Place the selected task with the calendar cursor                      |
| `:task sidebar`                                                      | Go to the tasks in the calendar sidebar                               |
| `:task place <task>`                                                 | Place a task at the calendar cursor                                   |
| `:task filter`, `:task sort <order>`, `:task details`                | Change the list                                                       |
| `:list new <name>`                                                   | Create a list                                                         |
| `:calendar list` (`:calendars`)                                      | List calendars                                                        |
| `:calendar show`, `hide` or `toggle <calendar>`                      | Change what is visible                                                |
| `:calendar default <calendar>`                                       | Choose the calendar for new events                                    |
| `:calendar add`                                                      | Add a calendar or an account                                          |
| `:import`                                                            | Import a calendar file                                                |
| `:export <calendar>`                                                 | Export a calendar as an iCalendar file                                |
| `:group new <name>`                                                  | Create a calendar group                                               |
| `:group toggle <group>`                                              | Show or hide a calendar group                                         |
| `:sync [account]`, `:sync status`                                    | Synchronize, or show the state of each account                        |
| `:theme <theme, system, light or dark>`                              | Change the appearance, or the theme of the current light or dark mode |
| `:accent <automatic, system, theme or #RRGGBB>`                      | Change the accent color                                               |
| `:style <style>`, `:motion <intensity>`                              | Change event style or motion                                          |
| `:scale <percent>`, `:scale up`, `down` or `reset`                   | Change the interface scale                                            |
| `:layout <layout>`, `:focus`                                         | Change the layout                                                     |
| `:sidebar`, `:timeline`, `:panel`, `:statusbar`, `:toolbar`          | Toggle a part of the window, or add `show` or `hide`                  |
| `:weeknumbers`, `:scheduled-time`, `:grid`, `:cursor`                | The same for calendar details                                         |
| `:dim-past [on or off]`                                              | Dim past events                                                       |
| `:settings [section]`, `:shortcuts`, `:keymap <standard or vim>`     | Open Settings or change the keymap                                    |
| `:config open` (`:config`), `reveal`, `reload`, `validate`, `export` | Work with the [configuration file](configuration.md)                  |
| `:upcoming`                                                          | Open the next event                                                   |
| `:notifications`, `:notifications settings`                          | Show the reminder history, or its settings                            |
| `:notifications test`                                                | Send a test notification                                              |
| `:snooze [minutes]`, `:dismiss`                                      | Act on the newest reminder                                            |
| `:menubar [show or hide]`                                            | Toggle the menu bar calendar                                          |
| `:update check` (`:update`), `:version` (`:whatsnew`)                | Check for updates, or show the version and its changes                |
| `:doctor`                                                            | Show diagnostics without event content or account names               |
| `:help [command]`, `:commands`                                       | Shortcuts, help for one command, or every command                     |
| `:quit`                                                              | Quit dayctl                                                           |

`:reload-config` still works. The command line in the event editor keeps its own commands, such as `:w` and `:q`.

### Dates

The same forms work in `:goto`, `:move`, the Go to date action and typed date fields. Date fields do not accept a time.

| Form                                                  | Meaning                                                                             |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `today`, `tomorrow`, `yesterday`                      | Relative to today                                                                   |
| `monday`, `next monday`, `last friday`, `this friday` | The coming day including today, after today, before today, or in this week          |
| `next week`, `last month`, `next year`                | One unit from today                                                                 |
| `+3d`, `-2w`, `+1m`, `+1y`                            | Days, weeks, months or years from today. A missing day becomes the end of the month |
| `2027-01-04`                                          | Always year, month, day                                                             |
| `4.1.2027`, `4/1`                                     | Read in the order of the date format setting. Without a year, this year             |
| `week 12`, `w12`, `week 12 2027`                      | Monday of the ISO week                                                              |
| `january`, `january 2027`, `4 january`                | The first of the month, or that day, in English or the system language              |
| `2027`                                                | 1 January                                                                           |
| `14:30`, `2:30 pm`, `now`                             | A time on the selected day. `now` also goes to today                                |
| `tomorrow 14:30`                                      | A day followed by a time                                                            |

The resolved date is shown before Enter. A date that does not exist, a week the year does not have and a two-digit year are rejected. Dates are local calendar days, so time zones and clock changes do not shift them.
