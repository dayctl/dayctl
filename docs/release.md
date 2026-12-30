# Release

A release is built on a Mac. GitHub Actions signs its updater archives on Linux, because only GitHub holds the updater key. Publishing is a separate, confirmed step. Patch, minor and major releases use the same commands.

## Steps

1. Finish the `Unreleased` changelog entries. On clean, current `main`, run `pnpm release:prepare patch|minor|major`, review the files, and merge them through a pull request.
2. When CI on `main` has succeeded, update `main`, type the tag to confirm, and wait:

   ```sh
   pnpm release
   ```

3. Do the [manual checks](#manual-checks) on the draft.
4. Verify the uploaded files again and publish:

   ```sh
   pnpm release:publish
   ```

`pnpm release` does the following, and stops at the first problem:

1. Requires clean `main` equal to `origin/main`, a version that is not published, and successful CI for the release commit.
2. Checks out the release commit in `~/Library/Caches/dayctl-release`, so files of your working copy cannot get into the build. It validates versions, changelog and migrations there and runs the [native checks](development.md#native-checks).
3. Builds and verifies both architectures and the universal archive. Compiled dependencies come from `src-tauri/target`.
4. Tags the commit, if it has no tag yet, and uploads the files to a draft.
5. Starts the `Release` workflow of `main` with the SHA-256 checksums of the files and waits for it.

The workflow signs only a draft whose tag is part of `main`, has successful CI, and holds exactly the files with these checksums. It reads the archives as data and never runs them, adds the signatures and `latest.json`, and verifies them against the public key of the application before it uploads them.

`CHANGELOG.md` is the source of the release notes. `release:prepare` also updates the version files and records new migrations in the [migration manifest](database.md#published-migration-history).

`publish` works on the version in `package.json` and refuses missing, extra, unsigned or changed files. Publish only with it; GitHub cannot stop a manual publication of an unverified draft.

## Failed releases

Run `pnpm release` again. Nothing is published, and it continues where it can:

| Stopped                          | The next run                                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------- |
| During checks or the build       | Starts them again. A new version has no tag yet, so a fix can still be merged.                           |
| During the upload                | Reuses the build and uploads only missing or damaged files.                                              |
| During signing, or while waiting | Reuses the build and the uploaded files, and signs all archives again. `gh run rerun RUN_ID` also works. |

A build is reused only for the same commit and with unchanged checksums. Run `pnpm release --rebuild` to replace it, for example after correcting a credential.

A tag that exists without a published release is reused: `pnpm release` builds the commit of that tag with the release scripts of the current `main`, as long as `package.json` on `main` still has the same version. It never moves a tag. If the tagged commit itself is broken, see [release tags](#release-tags).

## Release Mac

- The tools from [development](development.md#prerequisites), with Xcode 27 and both Rust targets.
- `gh auth login` with an account that can write to the repository.
- About 5 GB of free disk space.

### Credentials

| Name                                 | Source                                                                    | Used by      |
| ------------------------------------ | ------------------------------------------------------------------------- | ------------ |
| `GOOGLE_OAUTH_CLIENT_ID`             | environment, or GitHub Actions variable                                   | local build  |
| `GOOGLE_OAUTH_CLIENT_SECRET`         | environment, or Keychain                                                  | local build  |
| `MICROSOFT_OAUTH_CLIENT_ID`          | environment, or GitHub Actions variable; optional ([Outlook](outlook.md)) | local build  |
| `TAURI_SIGNING_PRIVATE_KEY`          | GitHub Actions secret                                                     | signing step |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | GitHub Actions secret                                                     | signing step |
| `HOMEBREW_TAP_TOKEN`                 | GitHub Actions secret                                                     | Homebrew     |

Store the Google client secret once. It is the secret of the desktop OAuth client in the Google Cloud console. `security` asks for the value, so it does not reach the shell history:

```sh
security add-generic-password -a dayctl -s "dayctl release: GOOGLE_OAUTH_CLIENT_SECRET" -T "" -w
```

GitHub does not show a stored secret again, and a release does not need the updater key on the Mac. Never replace, delete or regenerate that key: installed apps accept updates only from it.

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

A release is accepted only if every updater signature verifies against the public key in `tauri.macos.conf.json`, each application has the expected identifier, version, architecture, code signature and license files, each DMG passes `hdiutil verify` and holds the same executable as its updater archive, and `latest.json` matches the files. The build also fails if an OAuth value is missing from the application or the home directory of the Mac appears in it.

### Universal updater archive

dayctl 0.2.6 and earlier ask the updater for `darwin-universal` only. Every release therefore carries a universal archive, joined from the two builds with `lipo`. Removing it stops updates for those installations without an error. Later versions select the archive of the running architecture.

### Signing

- The updater signature proves that an update was signed with dayctl's key; the app enforces it.
- The app is signed ad hoc, which needs no certificate, and is not notarized, so macOS needs **Open Anyway** on first launch. A Developer ID signature and notarization would need Apple credentials, separate from the updater key.
- Never modify files after signing.

## Homebrew

Publishing a stable release runs `homebrew.yml`, which updates `Casks/dayctl.rb` in `dayctl/homebrew-tap` with `HOMEBREW_TAP_TOKEN`. If it fails, the release itself is not affected; run it again with `gh workflow run homebrew.yml -f tag=vX.Y.Z`. It never replaces a newer cask with an older version. To check the change without the workflow:

```sh
git clone https://github.com/dayctl/homebrew-tap.git /tmp/dayctl-tap
GITHUB_TOKEN="$(gh auth token)" node scripts/homebrew/update.mjs --tag vX.Y.Z --tap /tmp/dayctl-tap --dry-run
```

## Release tags

The tag of a published release is immutable: fix `main` and release a new patch version. A tag without a published release may be deleted, by hand, when its commit is broken and no release is running; delete its draft too. After the fix is merged, `pnpm release` creates it again.

## Production database check

Never run automated tests against the real database. Quit dayctl, back up, and inspect read-only:

```sh
DB="$HOME/Library/Application Support/app.dayctl.calendar/dayctl.sqlite3"
mkdir -p ~/dayctl-backups
sqlite3 "file:$DB?mode=ro" ".backup $HOME/dayctl-backups/dayctl-$(date +%Y%m%d-%H%M%S).sqlite3"
sqlite3 "file:$DB?mode=ro" "PRAGMA user_version; PRAGMA integrity_check; SELECT COUNT(*) FROM events;"
```

A `user_version` above the number of files in `src-tauri/migrations` means a newer build wrote the file, and older builds refuse it ([database](database.md#migrations)).
