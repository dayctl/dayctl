<p align="center">
  <img src="assets/branding/app-banner.png" alt="Yellowey — A keyboard-first calendar for focused planning" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/yllwey/yellowey/releases/latest">Releases</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="LICENSE">License</a>
</p>

---

## Features

- Day, week, and month calendar views
- Vim motions and keyboard-first navigation
- Two-way Google Calendar synchronization
- Multiple accounts and calendars
- Global search and command palette
- Local SQLite storage
- Customizable appearance and keyboard settings
- Automatic macOS updates

## Installation

### Homebrew

```sh
brew install --cask yllwey/tap/yellowey
```

`yllwey/tap` is the only supported tap. If you installed from an older tap (`marnguye/tap`), switch without touching your data:

```sh
brew uninstall --cask yellowey
brew untap marnguye/tap
brew install --cask yllwey/tap/yellowey
```

The cask defines no `zap`, so uninstalling never removes your data in `~/Library/Application Support/app.yellowey.calendar` or your Keychain items. Do not delete either.

### Manual installation

Download the latest macOS build from [GitHub Releases](https://github.com/yllwey/yellowey/releases/latest).

### Opening an unsigned build

Yellowey releases are not yet signed with an Apple Developer ID or notarized, so macOS Gatekeeper warns on first launch. This is expected; it is not a sign of a corrupt download. Four separate mechanisms are involved:

| Mechanism                         | What it proves                                           | Status today                                                  |
| --------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------- |
| Homebrew SHA-256                  | The downloaded DMG is the file the cask author published | Enforced by Homebrew                                          |
| Tauri updater signature           | In-app updates were signed with Yellowey's updater key   | Enforced by the app                                           |
| macOS code signature              | The app bundle is intact and has a stable identity       | None until ad-hoc signing ships (pending native verification) |
| Apple notarization and Gatekeeper | Apple scanned a Developer ID-signed app                  | Not provided                                                  |

To open the app: try to launch it, then go to **System Settings, Privacy & Security**, scroll to the Security section and choose **Open Anyway** for yellowey, then confirm. Never disable Gatekeeper globally.

For a development install you trust, you can instead clear the quarantine flag for this one app only:

```sh
xattr -d com.apple.quarantine /Applications/yellowey.app
```

This removes macOS's download warning for Yellowey and nothing else; only run it on a build whose checksum or source you verified. Yellowey never runs this command for you.

## Documentation

- [Contributing](CONTRIBUTING.md): setup and pull requests
- [Architecture](docs/architecture.md): how the application is built
- [Security](SECURITY.md): data handling and reporting

## License

Yellowey is licensed under the [MIT License](LICENSE).

Third-party dependencies retain their respective licenses.
See [Third-party notices](THIRD_PARTY_NOTICES.md).
