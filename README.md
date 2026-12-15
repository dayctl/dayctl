<p align="center">
  <img src="assets/branding/app-banner.png" alt="Yellowey" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/yllwey/yellowey/releases/latest">Releases</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="https://github.com/orgs/yllwey/projects/1">Roadmap</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="LICENSE">License</a>
</p>

Yellowey is an open-source calendar for macOS with Vim keybindings, two-way Google Calendar synchronization, and local SQLite storage.

## Features

- Day, week, and month calendar views
- Vim motions and modal keyboard navigation
- Multiple Google accounts and calendars with two-way synchronization
- Recurring events and series editing
- Global search and command palette
- Customizable appearance and keyboard settings
- Offline access and built-in app updates

## Installation

Yellowey supports Apple Silicon and Intel Macs.

### Homebrew

```sh
brew install --cask yllwey/tap/yellowey
```

To update Yellowey:

```sh
brew update
brew upgrade --cask --greedy yllwey/tap/yellowey
```

### Manual installation

Download the latest `.dmg` from [GitHub Releases](https://github.com/yllwey/yellowey/releases/latest), open the disk image, and drag Yellowey into your Applications folder.

### First launch

Yellowey is not yet notarized by Apple. If macOS prevents you from opening the app, verify that you downloaded it from the official release page or Homebrew tap, then run:

```sh
xattr -dr com.apple.quarantine /Applications/yellowey.app
```

Launch Yellowey:

```sh
open /Applications/yellowey.app
```

This removes the quarantine attribute from Yellowey without changing system-wide Gatekeeper settings.

## Development

Yellowey uses Tauri, Rust, React, TypeScript, and SQLite.

Install the toolchain from the [development guide](docs/development.md), then run:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm tauri dev --config '{"identifier":"app.yellowey.calendar.test"}'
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
- [Roadmap](https://github.com/orgs/yllwey/projects/1): planned features and development progress

## License

Yellowey is licensed under the [MIT License](LICENSE).

Third-party dependencies retain their respective licenses. See [Third-party notices](THIRD_PARTY_NOTICES.md).
