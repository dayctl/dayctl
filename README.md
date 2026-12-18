<p align="center">
  <img src="assets/branding/app-banner.png" alt="dayctl" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/dayctl/dayctl/releases/latest">Releases</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="https://github.com/orgs/dayctl/projects/1">Roadmap</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="LICENSE">License</a>
</p>

A keyboard-first calendar and personal productivity workspace for macOS. Open source, local-first, and designed around keyboard navigation.

## Features

- Day, week, and month calendar views
- Keyboard-first navigation with Vim-style motions and modes
- Local calendars that work without an account
- Multiple Google accounts and calendars with two-way synchronization
- CalDAV synchronization on macOS
- Recurring events and series editing
- Global search and command palette
- Configurable appearance, themes and keyboard settings
- Offline access, with changes synchronized later

## Installation

dayctl supports Apple Silicon and Intel Macs.

### Homebrew

```sh
brew install --cask dayctl/tap/dayctl
```

To update dayctl:

```sh
brew update
brew upgrade --cask --greedy dayctl/tap/dayctl
```

### Manual installation

Download the latest `.dmg` from [GitHub Releases](https://github.com/dayctl/dayctl/releases/latest), open the disk image, and drag dayctl into your Applications folder.

### First launch

dayctl is not yet notarized by Apple. If macOS prevents you from opening the app, verify that you downloaded it from the official release page or Homebrew tap, then run:

```sh
xattr -dr com.apple.quarantine /Applications/dayctl.app
```

Launch dayctl:

```sh
open /Applications/dayctl.app
```

This removes the quarantine attribute from dayctl without changing system-wide Gatekeeper settings.

## Development

dayctl uses Tauri, Rust, React, TypeScript, and SQLite.

Install the toolchain from the [development guide](docs/development.md), then run:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm tauri dev --config '{"identifier":"app.dayctl.calendar.test"}'
```

Google Calendar integration requires additional [OAuth configuration](docs/google-calendar.md). Local calendars work without it.

Run the project checks before submitting changes:

```sh
pnpm check
```

## Documentation

- [Development](docs/development.md): requirements and local setup
- [Architecture](docs/architecture.md): system design and codebase structure
- [Contributing](CONTRIBUTING.md): development workflow and contribution guidelines
- [Security](SECURITY.md): security practices and vulnerability reporting
- [Roadmap](https://github.com/orgs/dayctl/projects/1): planned features and development progress

## License

dayctl is licensed under the [MIT License](LICENSE).

Third-party dependencies retain their respective licenses. See [Third-party notices](THIRD_PARTY_NOTICES.md).
