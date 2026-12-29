# Release

A release is built on a Mac, or by the `Release` workflow. Both run the same script and leave a draft. Publishing is a separate, confirmed step.

## Steps

1. Finish the `Unreleased` changelog entries. On clean `main`, run `pnpm release:prepare patch|minor|major`, review the files, and merge them through a pull request.
2. Wait until CI on `main` succeeds, update `main`, then tag:

   ```sh
   pnpm release:tag
   ```

3. Build, sign, verify and upload the draft, on this Mac or on GitHub:

   ```sh
   pnpm release:draft
   gh workflow run release.yml --ref vX.Y.Z
   ```

4. Do the [manual checks](#manual-checks) on the draft.
5. Verify the uploaded files again and publish:

   ```sh
   pnpm release:publish
   ```

`draft` and `publish` work on the tagged commit of the version in `package.json`. If `main` has moved on, run `git switch --detach vX.Y.Z` first. Running `draft` again replaces the files of the draft. Publish only with `release:publish`; GitHub cannot stop a manual publication of an unverified draft.

`CHANGELOG.md` is the source of the release notes. `release:prepare` also updates the version files and records new migrations in the [migration manifest](database.md#published-migration-history).

## Release Mac

- Apple Silicon with the pinned tools from [development](development.md#prerequisites) and `rustup target add aarch64-apple-darwin x86_64-apple-darwin`. cargo tools in `~/.cargo/bin` are used before others.
- `gh auth login` with an account that can write to the repository.
- Quit `pnpm tauri dev`. License generation writes below `src-tauri`, which restarts a running development build.

### Credentials

| Credential                 | Source                                                          |
| -------------------------- | --------------------------------------------------------------- |
| Updater key                | `TAURI_SIGNING_PRIVATE_KEY`, or `~/.tauri/yellowey/updater.key` |
| Updater key password       | environment variable of the same name, or Keychain              |
| Google OAuth client secret | environment variable of the same name, or Keychain              |
| Google OAuth client ID     | GitHub Actions variable `GOOGLE_OAUTH_CLIENT_ID`                |
| Microsoft client ID        | GitHub Actions variable `MICROSOFT_OAUTH_CLIENT_ID`, optional   |

Store the two secrets once. `security` asks for the value, so it does not reach the shell history:

```sh
security add-generic-password -a dayctl -s "dayctl release: TAURI_SIGNING_PRIVATE_KEY_PASSWORD" -T "" -w
security add-generic-password -a dayctl -s "dayctl release: GOOGLE_OAUTH_CLIENT_SECRET" -T "" -w
```

macOS asks before each use. Without the Microsoft client ID the build does not offer [Outlook](outlook.md). Never commit the updater key or generate a new one: installed apps accept updates only from this key.

## Manual checks

- Install each DMG, open the app, sign in to Google and check that events are there. The Intel build runs on Apple Silicon with `arch -x86_64`.
- Open the draft over a copy of the previous version's data and check that events and settings are kept.
- After publishing, update an installed previous version from inside the app. The updater cannot read a draft.
- After publishing, check that the Homebrew workflow succeeded and `brew fetch --cask dayctl/tap/dayctl` passes.

## Distribution

`scripts/release/macosArtifacts.mjs` defines targets and asset names. A release has exactly nine assets:

- `dayctl_VERSION_aarch64.dmg`, `dayctl_VERSION_x64.dmg`
- `dayctl_VERSION_aarch64.app.tar.gz` and `.sig`, `dayctl_VERSION_x64.app.tar.gz` and `.sig`
- `dayctl_VERSION_universal.app.tar.gz` and `.sig`
- `latest.json`

The script fails unless both updater signatures verify against the public key in `tauri.macos.conf.json`, each application has the expected identifier, version, architecture, code signature and license files, each DMG passes `hdiutil verify` and holds the same executable as its updater archive, and `latest.json` matches the files.

### Universal updater archive

dayctl 0.2.6 and earlier ask the updater for `darwin-universal` only. Every release therefore carries a universal archive, joined from the two builds with `lipo`. Removing it stops updates for those installations without an error. Later versions select the archive of the running architecture.

### Signing

- The updater signature proves that an update was signed with dayctl's key; the app enforces it.
- The app is signed ad hoc and is not notarized, so macOS needs **Open Anyway** on first launch.
- Never modify files after signing.

## Homebrew

Publishing a stable release runs `homebrew.yml`, which updates `Casks/dayctl.rb` in `dayctl/homebrew-tap` with `HOMEBREW_TAP_TOKEN`. It can be started by hand with the tag. To check the change without the workflow:

```sh
git clone https://github.com/dayctl/homebrew-tap.git /tmp/dayctl-tap
GITHUB_TOKEN="$(gh auth token)" node scripts/homebrew/update.mjs --tag vX.Y.Z --tap /tmp/dayctl-tap --dry-run
```

## Release tags

The tag of a published release is immutable: fix `main` and release a new patch version. A tag without a published release may be deleted and created again after its fix is merged, when no release run is active.

## Production database check

Never run automated tests against the real database. Quit dayctl, back up, and inspect read-only:

```sh
DB="$HOME/Library/Application Support/app.dayctl.calendar/dayctl.sqlite3"
mkdir -p ~/dayctl-backups
sqlite3 "file:$DB?mode=ro" ".backup $HOME/dayctl-backups/dayctl-$(date +%Y%m%d-%H%M%S).sqlite3"
sqlite3 "file:$DB?mode=ro" "PRAGMA user_version; PRAGMA integrity_check; SELECT COUNT(*) FROM events;"
```

A `user_version` above the number of files in `src-tauri/migrations` means a newer build wrote the file, and older builds refuse it ([database](database.md#migrations)).
