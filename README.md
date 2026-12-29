<p align="center">
  <img src="assets/branding/app-banner.png" alt="dayctl: run your day" width="100%" />
</p>

<h1 align="center">run your own day.</h1>

<p align="center">A keyboard-first calendar and task manager for macOS. Like <code>systemctl</code>, but for your day.</p>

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

<p align="center">
  <a href="https://dayctl.github.io/web/">
    <img src="assets/screenshots/demo-preview.webp" alt="Keyboard demo: selecting a time range, creating an event and moving it, with each pressed key shown" width="100%" />
  </a>
</p>

## Install

```sh
brew install --cask dayctl/tap/dayctl
```

Or download the `.dmg` for your Mac from the [latest release](https://github.com/dayctl/dayctl/releases/latest) and drag dayctl into Applications.

> [!IMPORTANT]
> dayctl is not notarized by Apple yet. If macOS blocks the first launch, check that you got the app from the official release page or Homebrew tap, then run:
>
> ```sh
> xattr -dr com.apple.quarantine /Applications/dayctl.app
> ```

The [download page](https://dayctl.github.io/web/download/) has detailed instructions.

## Day, week and month

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/week-dark.webp" />
  <img src="assets/screenshots/week-light.webp" alt="Week view with three color-coded calendars, a mini month and an upcoming timeline" width="100%" />
</picture>

<table>
  <tr>
    <td width="50%"><img src="assets/screenshots/day.webp" alt="Day view of a single day" /></td>
    <td width="50%"><img src="assets/screenshots/month.webp" alt="Month view with week numbers" /></td>
  </tr>
</table>

Custom views show 2 to 6 days.

## Tasks beside your calendar

Capture a task, give it a list, a due date or a tag, and drag it into the week to plan time for it. Tasks stay on your Mac and need no account.

## Keyboard first

Choose the **Standard** keymap with arrows and `⌘`, or **Vim** with `h` `j` `k` `l`, counts and visual selection. Every shortcut can be rebound.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="assets/screenshots/visual-selection.webp" alt="Vim visual mode selecting a time range" />
      <p><b>Select, then create</b><br /><kbd>v</kbd> selects time, <kbd>a</kbd> creates the event.</p>
    </td>
    <td width="50%" valign="top">
      <img src="assets/screenshots/event-create.webp" alt="New event editor next to the selected time slot" />
      <p><b>Edit in place</b><br />Time, repeat rule, reminders, location and notes.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="assets/screenshots/command-palette.webp" alt="Command palette listing event and navigation actions" />
      <p><b>Command palette</b><br /><kbd>⌘</kbd> <kbd>K</kbd> reaches any action, event or setting.</p>
    </td>
    <td width="50%" valign="top">
      <img src="assets/screenshots/command-line.webp" alt="Command line suggesting themes" />
      <p><b>Command line</b><br /><code>:move friday 11:00</code>, <code>:goto next week</code>, <code>:theme dracula</code>.</p>
    </td>
  </tr>
</table>

[All shortcuts and commands](docs/keyboard-shortcuts.md)

## Make it yours

<table>
  <tr>
    <td width="50%"><img src="assets/screenshots/theme-dracula.webp" alt="Week view in the Dracula theme" /></td>
    <td width="50%"><img src="assets/screenshots/theme-catppuccin.webp" alt="Week view in the Catppuccin theme" /></td>
  </tr>
  <tr>
    <td width="50%"><img src="assets/screenshots/appearance-settings.webp" alt="Appearance settings with light, dark and automatic modes, accent colors and app icons" /></td>
    <td width="50%"><img src="assets/screenshots/keyboard-settings.webp" alt="Keyboard settings with keymap choice and editable bindings" /></td>
  </tr>
</table>

Themes, accent colors, event styles and workspace layouts, in Settings or in a plain [TOML file](docs/configuration.md).

## Calendars and sync

| Calendar                                | Support                                                            |
| :-------------------------------------- | :----------------------------------------------------------------- |
| Local calendars                         | Read and write, no account needed                                  |
| Google Calendar                         | Two-way sync, multiple accounts                                    |
| CalDAV (iCloud, Nextcloud, Fastmail, …) | Two-way sync                                                       |
| Subscriptions (`https`, `webcal`)       | View only                                                          |
| Outlook                                 | View only, in builds with a [Microsoft client ID](docs/outlook.md) |
| iCalendar, CSV, Excel                   | Import; export to iCalendar and CSV                                |

<p align="center">
  <img src="assets/screenshots/account-setup.webp" alt="Add calendar dialog with account, subscription, local and import choices" width="100%" />
</p>

## Sharing and invitations

See guests and join meetings, answer invitations, and share Google calendars you own.

<table>
  <tr>
    <td width="50%" valign="top"><img src="assets/screenshots/calendar-sharing.webp" alt="Sharing two calendars with an email address" /></td>
    <td width="50%" valign="top"><img src="assets/screenshots/invitation.webp" alt="Event details with guests, a meeting link and accept, maybe and decline buttons" /></td>
  </tr>
</table>

## Reminders and menu bar

<table>
  <tr>
    <td width="65%" valign="top"><img src="assets/screenshots/reminder.webp" alt="Reminder alert with snooze and open buttons" /></td>
    <td width="35%" valign="top"><img src="assets/screenshots/menu-bar-agenda.webp" alt="Menu bar agenda with the next event and a quick add field" /></td>
  </tr>
</table>

Native notifications, and a menu bar agenda with a countdown and quick add.

## Your data stays yours

dayctl is local-first. Your calendar data is stored on your Mac,
works offline and syncs directly with your connected providers.

There is no dayctl account, no central server, no analytics
and no telemetry.

Account credentials are stored in the macOS Keychain.
The local database is not encrypted by dayctl.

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
