# Release

The `Release` workflow builds, signs, verifies and uploads a draft. Publishing is a separate, confirmed step. Patch, minor and major releases use the same commands.

## Steps

1. Finish the `Unreleased` changelog entries. On clean, current `main`, run `pnpm release:prepare patch|minor|major`, review the files, and merge them through a pull request.
2. When CI on `main` has succeeded, update `main` and tag it:

   ```sh
   pnpm release:tag
   ```

   It requires successful CI for this exact commit, validates versions, changelog and migrations, and runs the [native checks](development.md#native-checks). After you type the tag to confirm, it pushes the tag and starts the workflow.

3. Wait for the workflow, then do the [manual checks](#manual-checks) on the draft.
4. Verify the uploaded files again and publish:

   ```sh
   pnpm release:publish
   ```

`publish` works on the version in `package.json`. If `main` has moved on, run `git switch --detach vX.Y.Z` first. Publish only with `release:publish`; GitHub cannot stop a manual publication of an unverified draft.

`CHANGELOG.md` is the source of the release notes. `release:prepare` also updates the version files and records new migrations in the [migration manifest](database.md#published-migration-history).

You need a Mac with the tools from [development](development.md#prerequisites) and `gh auth login` with an account that can write to the repository. Quit `pnpm tauri dev` before tagging: license generation writes below `src-tauri`, which restarts a running development build.

## Failed releases

A failed run leaves the tag in place and publishes nothing. Open the run and read which step failed:

| Symptom                                                                      | Action                                                                                           |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Cancelled without steps, "The job was not acquired by Runner of type hosted" | GitHub had no macOS runner. Wait, then `gh run rerun RUN_ID`. Nothing is wrong with the release. |
| A download, install or upload step failed                                    | `gh run rerun RUN_ID`                                                                            |
| Compilation, license or verification failed                                  | Fix `main`, then follow [release tags](#release-tags)                                            |
| The draft is incomplete or a file is wrong                                   | `pnpm release:draft` builds the tag again and replaces the files of the draft                    |

`pnpm release:draft` starts a new run for the tag of the version in `package.json`. Check [GitHub status](https://www.githubstatus.com) before a second retry, and do not start runs in parallel. `release:publish` refuses a draft with missing, extra or unverified files, so an incomplete draft cannot be published with it.

The workflow uses the standard `xcode-27` runner, because the app is built with the Xcode 27 SDK. It has one job, so a release waits for one runner only.

## Credentials

The workflow reads these from the repository. They are passed only to the steps that need them, and not to the frontend build or license generation:

| Name                                 | Kind               | Use                                               |
| ------------------------------------ | ------------------ | ------------------------------------------------- |
| `TAURI_SIGNING_PRIVATE_KEY`          | secret             | Signs updater archives                            |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | secret             | Unlocks the updater key                           |
| `GOOGLE_OAUTH_CLIENT_SECRET`         | secret             | Google sign-in                                    |
| `GOOGLE_OAUTH_CLIENT_ID`             | variable           | Google sign-in                                    |
| `MICROSOFT_OAUTH_CLIENT_ID`          | variable, optional | Without it the build has no [Outlook](outlook.md) |
| `HOMEBREW_TAP_TOKEN`                 | secret             | Pushes to the Homebrew tap                        |

GitHub does not show a stored secret again. Never replace, delete or regenerate the updater key: installed apps accept updates only from this key.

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

Publishing a stable release runs `homebrew.yml`, which updates `Casks/dayctl.rb` in `dayctl/homebrew-tap` with `HOMEBREW_TAP_TOKEN`. If it fails, the release itself is not affected; run it again with `gh workflow run homebrew.yml -f tag=vX.Y.Z`. It never replaces a newer cask with an older version. To check the change without the workflow:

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
