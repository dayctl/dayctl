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

## Search, palette and command line

| Action                  | Shortcut                     |
| ----------------------- | ---------------------------- |
| Search events           | `Mod+Shift+F`                |
| Command palette         | `Mod+K`                      |
| Command line (Vim only) | `:`                          |
| Keyboard shortcuts help | `F1`, `Mod+/`, or `?` in Vim |

Command line commands (verified against `calendarCommandLine.ts`): `:new`, `:new @Calendar name` (create on a specific calendar), `:goto DD.MM`, `:view 2`…`:view 6` (custom day count), `:theme <name>`, `:sync`.

## Settings and interface

| Action                 | Shortcut                       |
| ---------------------- | ------------------------------ |
| Open Settings          | `Mod+,`                        |
| Open a calendar window | `Mod+1`                        |
| Toggle the sidebar     | `Mod+B` (Standard) / `b` (Vim) |
| Cancel / close         | `Escape`                       |

Settings → Keyboard lets you search, filter to customized/unassigned/conflicting bindings, and reset the keymap. Standard bindings with no modifier only act while the calendar workspace has focus.
