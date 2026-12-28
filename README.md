<p align="center">
  <img src="assets/branding/app-banner.png" alt="dayctl: run your day" width="100%" />
</p>

<p align="center">Like <code>systemctl</code>, but for your day. A Vim-style calendar for macOS.</p>

<p align="center">
  <a href="https://github.com/dayctl/dayctl/releases/latest"><img src="https://img.shields.io/github/v/release/dayctl/dayctl?style=flat-square&labelColor=161614&color=FCC931" alt="Latest release" /></a>
  <img src="https://img.shields.io/badge/macOS-Apple%20Silicon%20%7C%20Intel-FCC931?style=flat-square&labelColor=161614" alt="macOS: Apple Silicon and Intel" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-FCC931?style=flat-square&labelColor=161614" alt="MIT license" /></a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/week-dark.png" />
  <img src="assets/screenshots/week-light.png" alt="dayctl week view with the event editor open" width="100%" />
</picture>

## Install

```sh
brew install --cask dayctl/tap/dayctl
```

Or download the `.dmg` from [GitHub Releases](https://github.com/dayctl/dayctl/releases/latest) and drag dayctl into Applications.

> [!IMPORTANT]
> dayctl is not notarized by Apple yet. If macOS blocks the first launch, check that you got the app from the official release page or Homebrew tap, then run:
>
> ```sh
> xattr -dr com.apple.quarantine /Applications/dayctl.app
> ```

<details>
<summary>Updating with Homebrew</summary>

```sh
brew update
brew upgrade --cask --greedy dayctl/tap/dayctl
```

</details>

## Keyboard

Your hands stay on the home row. Move through time with `h` `j` `k` `l`, select a range with `v`, press `a` and you have an event.

| Keys                                                  | Action                           |
| :---------------------------------------------------- | :------------------------------- |
| <kbd>h</kbd> <kbd>j</kbd> <kbd>k</kbd> <kbd>l</kbd>   | Move by day and time slot        |
| <kbd>[</kbd> <kbd>]</kbd> · <kbd>H</kbd> <kbd>L</kbd> | Previous / next period · month   |
| <kbd>g</kbd><kbd>g</kbd> · <kbd>G</kbd>               | Start / end of month             |
| <kbd>t</kbd>                                          | Jump to today                    |
| <kbd>d</kbd> <kbd>w</kbd> <kbd>m</kbd>                | Day, week, month view            |
| <kbd>v</kbd> · <kbd>V</kbd>                           | Select a time range · whole days |
| <kbd>a</kbd> <kbd>e</kbd> <kbd>x</kbd>                | Add, edit, delete                |
| <kbd>y</kbd> <kbd>p</kbd> <kbd>u</kbd>                | Copy, paste, undo reschedule     |
| <kbd>f</kbd>                                          | Find a visible event             |
| <kbd>:</kbd>                                          | Command line                     |
| <kbd>?</kbd>                                          | All shortcuts                    |

Prefer arrows and `⌘`? Switch to the Standard keymap, or rebind any shortcut in Settings. See the [full shortcut reference](docs/keyboard-shortcuts.md) for everything above and more.

### Command line

Type `:` (or `⌘⇧K`) and go: `:today`, `:week`, `:new`, `:theme`, `:sync`, `:goto next friday`. See [all commands](docs/keyboard-shortcuts.md#command-line).

<img src="assets/screenshots/command-line.png" alt="Command line with suggestions" width="100%" />

### Command palette

Press `⌘K` to reach any action by name.

<img src="assets/screenshots/command-palette.png" alt="Command palette" width="100%" />

## Features

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="assets/screenshots/month-view.png" alt="Month view" />
      <p><b>Day, week and month</b><br />Plus 2 to 6 day views with <code>g2</code> to <code>g6</code>.</p>
    </td>
    <td width="50%" valign="top">
      <img src="assets/screenshots/themes.png" alt="Theme settings" />
      <p><b>Themes</b><br />Dracula, Catppuccin, Nord, Gruvbox, Solarized, Tokyo Night.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="assets/screenshots/search.png" alt="Event search" />
      <p><b>Search</b><br />Find any event with <code>/</code>.</p>
    </td>
    <td width="50%" valign="top">
      <img src="assets/screenshots/keyboard-settings.png" alt="Keyboard settings" />
      <p><b>Your keys</b><br />Search, rebind and check for conflicting shortcuts.</p>
    </td>
  </tr>
</table>

## Sync and privacy

- **Google Calendar:** multiple accounts, two-way sync.
- **CalDAV:** sync with your own server or provider.
- **Outlook:** view only, in builds with a Microsoft client ID.
- **Calendar subscriptions:** view an `https` or `webcal` calendar.
- **Local calendars:** no account needed.
- **Import and export:** iCalendar and CSV, and import from Excel.
- **Offline first:** keep working, changes sync later.
- **No analytics.** Events live in a local SQLite database. It is not encrypted; see [Security](SECURITY.md).

## Roadmap

### Platform support

| Platform | Architecture                        | Status               |
| :------- | :---------------------------------- | :------------------- |
| macOS    | Apple Silicon and Intel (universal) | Available            |
| Linux    | —                                   | Planned              |
| Windows  | —                                   | Planned              |
| iOS      | —                                   | Future consideration |
| Android  | —                                   | Future consideration |

The current release is one universal binary for Apple Silicon and Intel. Separate, smaller per-architecture downloads are in progress; this table will split once they are published.

### Product direction

- Calendar interaction and performance
- Additional calendar providers
- Advanced keyboard commands
- Structured event descriptions and checklists
- Task management
- Email-to-calendar workflows

Follow development on the [project board](https://github.com/orgs/dayctl/projects/1).

## Development

Built with Tauri, Rust, React, TypeScript and SQLite. Install the toolchain from the [development guide](docs/development.md), then:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm tauri dev
```

Google sign-in needs your own [OAuth client](docs/google-calendar.md). Run `pnpm check` before opening a pull request.

[Development](docs/development.md) · [Architecture](docs/architecture.md) · [Keyboard shortcuts](docs/keyboard-shortcuts.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## License

[MIT](LICENSE). Third-party dependencies keep their own licenses, see [Third-party notices](THIRD_PARTY_NOTICES.md).
