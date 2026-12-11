# Security

## Reporting

Do not post vulnerability details in a public issue. Use GitHub's private vulnerability reporting on this repository if it is offered; otherwise open an issue that only asks for a private contact.

## Data handling

- Events are stored in a local SQLite database that Yellowey does not encrypt. On macOS, other processes of the same user can read it.
- Google refresh tokens are stored in macOS Keychain.
- The application has no analytics. Network access happens in the native layer, for Google Calendar and updates.
- Updates are verified with Tauri updater signatures, which are separate from Apple code signing and notarization.

The security boundaries are described in [architecture](docs/architecture.md#security-boundaries).
