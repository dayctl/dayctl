<p align="center">
  <img src="assets/branding/app-banner.png" alt="dayctl" width="100%" />
</p>

<h1 align="center">dayctl — keyboard-first calendar and task manager for macOS</h1>

<p align="center"><b>run your own day.</b></p>

<p align="center">
  Your calendar and tasks. One workspace.<br />
  Free, open source and local first, with Vim keybindings when you want them.
</p>

<p align="center">
  <a href="https://dayctl.github.io/web/">Website</a> ·
  <a href="https://dayctl.github.io/web/download/">Download</a> ·
  <a href="https://dayctl.github.io/web/shortcuts/">Shortcuts</a> ·
  <a href="https://dayctl.github.io/web/changelog/">Changelog</a>
</p>

<p align="center">
  <a href="https://github.com/dayctl/dayctl/releases/latest"><img src="https://img.shields.io/github/v/release/dayctl/dayctl?style=flat-square&labelColor=161614&color=FCC931" alt="Latest release" /></a>
  <img src="https://img.shields.io/badge/macOS-Apple%20Silicon%20%7C%20Intel-FCC931?style=flat-square&labelColor=161614" alt="macOS: Apple Silicon and Intel" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-FCC931?style=flat-square&labelColor=161614" alt="MIT license" /></a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/week-dark.webp" />
  <img src="assets/screenshots/week-light.webp" alt="Week view with events from three calendars, task time blocks with check rings, and today's tasks in the sidebar" width="100%" />
</picture>

dayctl puts your calendar and your to-do lists in one macOS window. See the week, write down what needs doing, and drag a task into the calendar to give it a time. It works with Google Calendar and CalDAV, or with no account at all.

- **Keyboard first.** Standard macOS shortcuts or a Vim keymap, a command palette and a command line.
- **Local first.** Events and tasks are stored on your Mac and work offline.
- **Customizable.** Themes, layouts, event styles and every shortcut, in Settings or in a text file.
- **Open source.** MIT licensed and free.

## Installation

```sh
brew install --cask dayctl/tap/dayctl
```

Or download the `.dmg` for your Mac from the [latest release](https://github.com/dayctl/dayctl/releases/latest) and drag dayctl into Applications. There are separate downloads for Apple Silicon and Intel. The [download page](https://dayctl.github.io/web/download/) has detailed instructions.

> [!IMPORTANT]
> dayctl is not notarized by Apple yet. If macOS blocks the first launch, check that you got the app from the official release page or Homebrew tap, then run:
>
> ```sh
> xattr -dr com.apple.quarantine /Applications/dayctl.app
> ```

## Calendar

- Day, week and month views, and custom views of 2 to 6 days
- Several calendars with colors, groups and drag-and-drop ordering
- Repeating events, with changes to one occurrence or the whole series
- Drag to move, resize and undo
- Native notifications with snooze, and a menu bar agenda with a countdown and quick add
- Guests, meeting links and answers to invitations; sharing for Google calendars you own

<table>
  <tr>
    <td width="50%"><img src="assets/screenshots/month.webp" alt="Month view with week numbers, all-day events and due dates" /></td>
    <td width="50%"><img src="assets/screenshots/event-create.webp" alt="Event editor next to the selected time" /></td>
  </tr>
</table>

## Tasks and to-do lists

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/task-details-dark.webp" />
  <img src="assets/screenshots/task-details.webp" alt="A task list with the details of one task: time blocks, due date, estimate, Markdown notes and subtasks" width="100%" />
</picture>

- **Views:** Inbox, Today, Upcoming, Anytime, Someday and Completed
- **Organization:** lists with colors and icons, tags, priorities, due dates and subtasks
- **Notes** in Markdown, and time estimates
- **Quick capture:** <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>N</kbd> adds a task from anywhere in dayctl; type `@list`, `#tag`, `!priority` or `^date` in the line
- **Filtering, grouping and sorting**, with the list alone, next to the details or next to the day's plan

Tasks are local. They are not synchronized to Google Calendar, CalDAV or another computer. [How tasks work](docs/tasks.md)

## Time blocking

Drag a task into the week, or select it and press <kbd>P</kbd> to place it with the calendar cursor. It becomes a time block beside your events. Move it, resize it, split the work into several blocks, and complete the task right there.

<img src="assets/screenshots/task-placement.webp" alt="A task being placed in the week with the keyboard, with a preview of its day and time" width="100%" />

## Vim and keyboard navigation

Choose the **Standard** keymap with arrows and <kbd>⌘</kbd>, or **Vim** with motions, counts and visual selection. Both cover the calendar, tasks and the sidebar, and every shortcut can be rebound.

|                              | Standard        | Vim                 |
| :--------------------------- | :-------------- | :------------------ |
| Move by day or time          | `←` `→` `↑` `↓` | `h` `l` `k` `j`     |
| New event or task            | `⌘N`            | `a`                 |
| Select a time range          | with the mouse  | `v`, then `j` / `k` |
| Calendar / Tasks             | `⌘1` / `⌘2`     | `⌘1` / `⌘2`         |
| Complete a task              | `Space`         | `Space`             |
| Place a task in the calendar | `⇧⌘P`           | `P`                 |

<p align="center">
  <img src="assets/screenshots/demo-preview.webp" alt="Keyboard demo: adding a task, placing it in the calendar, making it longer, moving it and completing it, with each pressed key shown" width="100%" />
</p>

[All shortcuts and commands](docs/keyboard-shortcuts.md)

## Command palette and command line

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="assets/screenshots/command-palette-crop.webp" alt="Command palette with results for the word task and their shortcuts" />
      <p><b>Command palette</b><br /><kbd>⌘</kbd> <kbd>K</kbd> finds any action, event, task, calendar or setting.</p>
    </td>
    <td width="50%" valign="top">
      <img src="assets/screenshots/command-line-crop.webp" alt="Command line suggesting themes" />
      <p><b>Command line</b><br /><code>:move friday 11:00</code>, <code>:goto next week</code>, <code>:task due tomorrow</code>, <code>:theme dracula</code>.</p>
    </td>
  </tr>
</table>

## Customization

Seven themes in light and dark, accent colors, five event styles and four layouts. Reorder the workspaces and the sidebar, choose what a task row shows, and change any shortcut. Everything is in Settings and in one readable [TOML file](docs/configuration.md).

<table>
  <tr>
    <td width="50%"><img src="assets/screenshots/theme-dracula.webp" alt="Week view in the Dracula theme" /></td>
    <td width="50%"><img src="assets/screenshots/theme-gruvbox.webp" alt="Week view in the Gruvbox light theme" /></td>
  </tr>
</table>

```toml
[appearance]
dark_theme = "dracula"

[keyboard]
vim = true

[aliases]
gm = "goto next monday"
```

## Calendar provider support

| Calendar                                | Support                                                            |
| :-------------------------------------- | :----------------------------------------------------------------- |
| Local calendars                         | Read and write, no account needed                                  |
| Google Calendar                         | Two-way sync, multiple accounts                                    |
| CalDAV (iCloud, Nextcloud, Fastmail, …) | Two-way sync                                                       |
| Subscriptions (`https`, `webcal`)       | View only                                                          |
| Outlook                                 | View only, in builds with a [Microsoft client ID](docs/outlook.md) |
| iCalendar, CSV, Excel                   | Import; export to iCalendar and CSV                                |

In Google and CalDAV calendars you can change one occurrence of a series or all of them, but not this and following events. Calendars and events you may only view stay read-only. [Provider details](docs/calendar-providers.md)

## Local-first privacy

dayctl stores your calendar data and tasks on your Mac, works offline and syncs directly with the calendar providers you connect.

There is no dayctl account, no central server, no analytics and no telemetry.

Account credentials are stored in the macOS Keychain. The local database is not encrypted by dayctl.

[Privacy Policy](https://dayctl.github.io/web/privacy/) · [Security](SECURITY.md)

## Development

Built with Tauri, Rust, React, TypeScript and SQLite.

Follow the [development guide](docs/development.md) to set up
the required toolchain.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm tauri dev
```

For Google Calendar integration in development, configure your
own [OAuth client](docs/google-calendar.md).

## Contributing

Contributions, ideas and feedback are welcome.

[Contributing guide](CONTRIBUTING.md) · [Architecture](docs/architecture.md) · [Issues](https://github.com/dayctl/dayctl/issues) · [Project board](https://github.com/orgs/dayctl/projects/1)

## License

[MIT](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
