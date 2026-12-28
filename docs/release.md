# Release

The `./deploy` command is the release interface used throughout this document; see [its full command reference](development.md#repository-tooling) for what each subcommand does and does not do.

## Changelog

`CHANGELOG.md` is the source of truth. `scripts/release/changelog.mjs` parses its headings and entries for the build, release preparation and release validation. Vite embeds released sections as application data; Unreleased entries never enter the bundle.

`pnpm release:prepare patch|minor|major` validates the version sources, moves completed Unreleased entries under the new version, updates the application manifests, dayctl's Cargo lock entry and the iOS version fields, and records unreleased migrations in the [migration manifest](database.md#published-migration-history). It checks the migration history first and the written version and notes last. If that validation fails, only the files it touched are restored. A dry run reports the proposed version and files without writing. Preparation does not run the test suites: the release pull request does.

## Repository workflow

Use short-lived branches and pull requests into `main`. `ci.yml` has no aggregating job, so the branch ruleset must require all four of its jobs as separate status contexts: `dependency-review`, `frontend`, `native`, `browser`. Dependabot opens pull requests and never merges them. Keep signing and Homebrew credentials out of CI and test jobs.

Recommended repository settings (not verified by this document): require pull requests for `main`, require the `dependency-review`, `frontend`, `native` and `browser` status contexts, block force pushes and branch deletion, protect `v*` tags from update and deletion, default Actions permissions to read, and require a maintainer to publish a draft release. Enable the dependency graph and Dependabot alerts. Enable secret scanning and CodeQL only where the plan supports them, and check the Security tab before claiming coverage.

## Publishing a release

Releases are built on an Apple Silicon Mac. GitHub builds are a [fallback](#github-fallback).

1. Finish the Unreleased changelog entries. On clean `main`, run `./deploy release patch|minor|major`, review the files, commit them and merge them through a pull request.
2. Wait until CI on `main` succeeds for the merged commit, update `main`, and run the rest from that commit:

   ```sh
   ./deploy release tag
   ./deploy release local
   ```

3. Test the draft as described in [manual checks](#manual-checks).
4. Run `./deploy release publish` and type the tag to confirm. Publishing starts the Homebrew workflow.

If `release local` stops, fix the reported problem and run it again. It continues with every file that is still valid. If `main` has moved on, run `git switch --detach vX.Y.Z` first: both commands work only on the clean, tagged commit.

### Preparing the Mac

- `./deploy doctor` must pass with the pinned Node, pnpm, Rust, Xcode, cargo-deny and cargo-about, and both macOS Rust targets. With nvm, run `nvm use 24.24.0` first. The release uses cargo tools in `~/.cargo/bin` before others, so a newer Homebrew cargo-deny does not matter.
- `gh auth login` with an account that can write to the repository.
- Quit `pnpm tauri dev`. License generation writes below `src-tauri`, which restarts a running development build.

### Credentials

| Credential                 | Source, in order                                                                               |
| -------------------------- | ---------------------------------------------------------------------------------------------- |
| Updater key                | `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PATH`, `~/.tauri/yellowey/updater.key` |
| Updater key password       | `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, Keychain, hidden prompt                                  |
| Google OAuth client ID     | GitHub Actions variable `GOOGLE_OAUTH_CLIENT_ID` only                                          |
| Google OAuth client secret | `GOOGLE_OAUTH_CLIENT_SECRET`, Keychain, hidden prompt                                          |
| Microsoft client ID        | GitHub Actions variable `MICROSOFT_OAUTH_CLIENT_ID` only, optional                             |
| GitHub                     | The `gh` session                                                                               |

The first run asks for the password and the client secret. Both are checked before any build: the password signs a test file that must verify against the public key in `tauri.macos.conf.json`, and Google is asked whether it knows the client. Only then does the command offer to store them in the login Keychain, as `dayctl release: NAME`. macOS asks before each use; choosing **Always Allow** gives every program that runs `security` access to the entry. Delete an entry in Keychain Access to be asked again.

After storing a value the command reads it back, which makes macOS ask once more, and reports whether the entry was stored. If you deny access, or the entry cannot be stored, the release continues with the value you typed.

Without the client ID variable the release stops. A different `GOOGLE_OAUTH_CLIENT_ID` in the shell is an error, so a test client cannot reach a release. `MICROSOFT_OAUTH_CLIENT_ID` follows the same rule. When the variable is not set, the release continues without [Outlook](outlook.md) and says so. The local release and the GitHub workflow read the same variables, and the local release accepts a build only when it contains both client IDs.

Do not pass the password through shell variables. `read` removes spaces and backslashes, `echo` expands escapes, and `security` prints passwords with accents as hexadecimal, so the key is rejected although the password is right. The prompt and the Keychain entry keep it exactly.

### Manual checks

No automated check covers these. Do them on the draft before publishing:

- Install each DMG, open the app, sign in to Google and check that existing events are there. The Intel build runs on Apple Silicon with Rosetta (`arch -x86_64`).
- After publishing, update an installed previous version from inside the app and confirm that settings, accounts and events are kept. The updater cannot read a draft, so this is not possible earlier.
- Check that the Homebrew workflow succeeded.

A CI run counts only if it is a successful `push` run of `ci.yml` for the exact tagged SHA on `main`. Failed, pending, cancelled, inaccessible or unrelated runs do not count. `ci.yml` runs its full, unconditional job set on every trigger — pull request or push alike, regardless of the diff — so a `main` CI run is always complete; each of its four jobs is independently required, and none is ever expected to be skipped.

A pull request run does not count, even when a squash or rebase merge produces the same files. Pull request CI tests a temporary merge commit that the run does not record, so its result cannot be tied to the released source without extra bookkeeping. The run on `main` needs none.

## Distribution

| Architecture  | Rust target            | Asset suffix | Updater platform |
| ------------- | ---------------------- | ------------ | ---------------- |
| Apple Silicon | `aarch64-apple-darwin` | `aarch64`    | `darwin-aarch64` |
| Intel         | `x86_64-apple-darwin`  | `x64`        | `darwin-x86_64`  |

`scripts/release/macosArtifacts.mjs` is the only definition of targets and asset names; local builds, the workflow matrix, verification and Homebrew read it. A release has exactly nine assets:

- `dayctl_VERSION_aarch64.dmg`, `dayctl_VERSION_x64.dmg`
- `dayctl_VERSION_aarch64.app.tar.gz` and `.sig`, `dayctl_VERSION_x64.app.tar.gz` and `.sig`
- `dayctl_VERSION_universal.app.tar.gz` and `.sig`
- `latest.json`

### Migration from universal builds

dayctl 0.2.6 and earlier ask the updater for the single platform `darwin-universal`, whatever the Mac. Without that key they stop receiving updates, so every release carries a universal updater archive under it. It is not a third compile: the assembly job joins the two built executables with `lipo`, signs the bundle ad hoc and signs the archive with the updater key. There is no universal DMG.

Later builds do not override the updater target. The pinned updater (2.14.1) looks up `darwin-<arch>-app`, then `darwin-<arch>`, where `<arch>` is the architecture of the running executable. A universal install therefore moves to the bridge release first and to a single-architecture build at the release after it. An Intel build, or a universal app forced to open with Rosetta, running on Apple Silicon reports `x86_64` and stays on Intel builds; reinstalling the Apple Silicon DMG or cask fixes it.

Keep the bridge for as long as installs of 0.2.6 or earlier must be able to update. Removing it strands them without an error message about the cause.

Releases up to 0.2.6 keep their universal DMG and stay installable. A universal cask moves to split downloads on the first split release and never moves back.

## Release builds

`./deploy release local` does this, under a lock that allows one `./deploy` release operation at a time:

1. Checks the pinned tools, the clean tagged commit, version files, notes, migration history, exact-commit CI, that the tag on GitHub is the same commit, that the release is unpublished, and that no GitHub release run is active.
2. Resolves and checks the [credentials](#credentials).
3. Builds the frontend and license resources once, then Apple Silicon and Intel one after the other in the existing `src-tauri/target` directories. Intel is cross-compiled.
4. Signs each updater archive, verifies the packages and records their [provenance](#provenance).
5. Creates the universal updater bridge and `latest.json`, uploads the draft, then downloads and [verifies](#draft-verification) every byte.

`./deploy release publish` repeats the first group of checks without the toolchain, verifies the draft again and asks for the tag. It compares the uploaded files with the local ones, and refuses if the draft changed or a GitHub release run started while it waited for the answer.

The working tree and commit are checked again after each compilation, before the bridge is signed and staged, and before upload, also when both builds are reused. Before the draft is created or updated, and before each old file in it is deleted, the command checks the source and active GitHub release runs again. Publication checks active runs again too.

### Resuming

State is kept in `src-tauri/target/release-local/vX.Y.Z`, which Git ignores. For each architecture the command uses the first valid of: the signed local build, a build of an earlier GitHub release run for the same tag, the compiled but unsigned local build. Otherwise it compiles.

A file is reused only if its record names the same repository, commit, tag and target, its size and SHA-256 match, and the executable contains the current Google client. A local record must name the same Rust, Xcode and Node versions. A build that has a signature must also pass the package verification below. Anything else is deleted with a message and built again.

### Provenance

Each build directory has a `provenance-<suffix>.json` with repository, commit, tag, target, and the size and SHA-256 of its files. `origin` is `local` with the toolchain in `builder`, or `github` with the workflow run and attempt. A local record that names a workflow run is rejected. The GitHub workflow accepts only files of its own run. A local release also accepts files of a GitHub run, but only of a run that GitHub reports for the same tag and commit. These records are not uploaded.

The records detect mistakes and damage, not an attacker who controls the Mac: whoever can change the files can change the records too. The updater signature is the protection for users.

### GitHub fallback

Use it when no suitable Mac is available. Nothing starts it automatically:

```sh
gh workflow run release.yml --ref vX.Y.Z
```

It validates the tag on Linux, builds both architectures in parallel on macOS and leaves a verified draft. `./deploy release local` refuses to run while it is active. If it fails, use **Re-run failed jobs**, or run `./deploy release local`, which reuses a finished architecture for the 7 days GitHub keeps it.

`./deploy release publish` also publishes a draft that the fallback built. It then requires that the newest release run for the tag succeeded, downloads the builds that run kept, compares both DMGs, archives and signatures with the draft, and requires that GitHub Actions uploaded every file. After 7 days those builds are gone: run the fallback or `./deploy release local` again. After the fallback replaced a local draft, delete `src-tauri/target/release-local/vX.Y.Z` first, so that the draft is not compared with the old local files.

### Concurrent releases

Do not start the fallback, or a release on a second Mac, while a local release runs. The checks for active runs make a conflict unlikely, not impossible:

- GitHub has no conditional write. A run that starts between a check and the change that follows it is not seen, and a new run can take a few seconds to be listed.
- The lock covers one Mac. Two Macs can write to the same draft.

A conflict damages only the draft: `./deploy release publish` compares every file again and refuses a mixed one. Run `./deploy release local` again to repair it. A published release is never changed.

### Trust model

- Local: the compiler gets only the Google client, the signer only the updater key and password, and no other step gets either. They are passed in the environment, never as arguments, so other programs of the same macOS user could read them while a step runs. GitHub tokens are removed from build steps.
- GitHub: the `validate` job holds no build tooling. Updater signing secrets are exposed only to the Tauri build step and the bridge step. Dependency installation, caching, the frontend build and license generation have no secrets, and Tauri skips its own `beforeBuildCommand`.
- Build jobs have a read-only token. Only `signed-draft` has `contents: write`.
- Caches are keyed by lockfile or toolchain fingerprint. Caches written by pull requests are invisible to `main` and tags. Compiled output (`target/`) is never restored for a release. Cached license tools are reused only when their recorded SHA-256 matches, which detects corruption, not a hostile cache writer.
- Assembly rejects files whose [provenance](#provenance) does not match, and any missing or extra file.

### Draft verification

Each build is checked when it is recorded. `verify-release.mjs` downloads all nine uploaded assets and fails unless all of this holds:

- Exactly those assets exist, are `uploaded`, match GitHub's size and SHA-256 digest, and are byte-identical to the staged files. For a draft that GitHub built, the files its run kept take the place of the staged ones ([fallback](#github-fallback)). They do not include the universal archive and `latest.json`, which are checked by signature, content and uploader.
- Each updater signature, including its trusted comment, verifies against the public key in `tauri.macos.conf.json`.
- Each updater archive holds only regular files and directories under `dayctl.app`, with no duplicates, traversal, links or trailing data. It is read in memory with size and member limits and written only after those checks.
- Each DMG passes `hdiutil verify`. Every application, from a DMG or an archive, has identifier `app.dayctl.calendar`, the tagged version, the single regular executable `dayctl` with exactly the expected architectures, a strict code signature and the five license resources.
- For each architecture the executable in the DMG and in the updater archive are byte-identical. Tauri signs the bundle once and packages that bundle twice.
- `latest.json` has the tag's version and notes, exactly the expected platform keys, and for each the matching archive URL and signature.

GitHub cannot stop a maintainer from publishing the draft by hand, so publish only with `./deploy release publish`.

### Local measurements

Apple Silicon workstation, ad hoc signing, disposable updater key, empty Cargo target directory, other work loading the machine. These are not GitHub runner times. The universal column is the published 0.2.6 release, and its application size is a local 0.2.6 build.

| Size in bytes   | Universal 0.2.6 | Apple Silicon |      Intel |
| --------------- | --------------: | ------------: | ---------: |
| Executable      |      26,792,624 |    12,538,560 | 14,194,720 |
| DMG             |      14,975,837 |     8,304,599 |  8,905,745 |
| Updater archive |      14,092,735 |     7,264,354 |  7,825,012 |

The universal bridge archive is 13,512,982 bytes. Building took 299 s for Apple Silicon and 333 s for Intel, run one after the other, after 41 s for the frontend and licenses. Creating the bridge took 2 s and verifying all nine files 10 s.

### Release tags

The tag of a published release is immutable. Never move, delete or overwrite it; fix `main` and release a new patch version instead. Inspect remote state before acting:

```sh
git ls-remote --tags origin "refs/tags/vX.Y.Z"
gh release view vX.Y.Z --json tagName,isDraft,isPrerelease,publishedAt,url
```

A version whose release was never published can be tagged again after its fix is merged, because no installation or cask refers to it. Confirm that `gh release view` reports no release or only a draft and that no release run is active, delete the tag locally and on GitHub, then run `./deploy release tag` on the new `main` commit once its CI succeeds. Never do this after publication.

Never copy the updater signing key into the repository, and never generate a new one for a release.

## Signing and updates

Four mechanisms are separate:

| Mechanism                         | Proves                                                 | Status                                                                         |
| --------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Homebrew SHA-256                  | The DMG is the file the cask names                     | Enforced by Homebrew                                                           |
| Tauri updater signature           | An update archive was signed with dayctl's updater key | Enforced by the app                                                            |
| macOS code signature              | The app bundle is intact and has a stable identity     | Ad-hoc signing configured for future builds; published releases do not have it |
| Apple notarization and Gatekeeper | Apple scanned a Developer ID signed app                | Not provided                                                                   |

- Releases require the updater key and its password. Keep them only on the release Mac ([credentials](#credentials)) and in GitHub Actions secrets, with a secure backup. Rotating the key needs a migration release signed by the old key.
- `src-tauri/tauri.macos.conf.json` sets `bundle.macOS.signingIdentity` to `-`, so Tauri signs the `.app` ad hoc before it creates the updater archive and signature. Never modify artifacts after signing. Ad-hoc signing does not satisfy Developer ID requirements, notarization or Gatekeeper, and the app still needs **Open Anyway** on first launch.
- Keychain access across ad-hoc signed updates has not been verified natively.
- A future Developer ID build overrides the identity with `APPLE_SIGNING_IDENTITY` and adds notarization credentials. The current process does not require Apple credentials.

`pnpm tauri build --target <target> --bundles app,dmg --config '{"bundle":{"createUpdaterArtifacts":false}}'` (see [development](development.md#packaging-one-architecture)) creates a local unsigned or ad-hoc artifact for one architecture; inspect its architecture, bundle metadata, code signature and licenses manually as shown there. It does not create updater archives; `./deploy release local` and the GitHub fallback do that, for both architectures, signed.

In-app updates:

- `app/updates` owns the stable-version policy, update state, six-hour schedule and install coordination. `platform/tauri` owns updater resources and native lifecycle commands. Browser and mobile builds never check for updates.
- Automatic patch downloads are on by default. Installation waits for the dayctl Quit action (`Cmd+Q`) when no editor, database operation or calendar gesture is active; the app operation lock blocks new writes and gestures from the final check through installation. Minor and major updates need download approval and an explicit **Install and restart**.
- The updater reads `latest.json` from the latest published GitHub release (never drafts) and selects the archive for the running architecture ([migration](#migration-from-universal-builds)). A newer minor or major release always needs approval, even if it supersedes an older patch.
- Tauri retains each update and its payload as native resources. A download does not survive a restart, and a failed operation clears the candidate so Settings can retry.
- Tao has no hook to intercept termination, so update-on-quit applies only to the Quit action and `Cmd+Q`. Dock Force Quit, shutdown and other system terminations skip the update.

## Homebrew

Publishing a stable release updates `Casks/dayctl.rb` in `dayctl/homebrew-tap`. Drafts and prereleases are ignored.

`homebrew.yml` publishes from a pinned Linux runner on `release: published` and manual `workflow_dispatch` with a `tag` input. `homebrew-verify.yml` runs the macOS-only checks separately, so macOS runner capacity can never block publication. A failure there is reported on its own.

| Check                                                                                                 | Where                                |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Stable tag format, published release, both architecture DMGs (or one historical universal), URLs      | Linux, `scripts/homebrew/update.mjs` |
| DMG download bounded, hashed and compared with GitHub's digest and size                               | Linux, `update.mjs`                  |
| Generated cask differs from the old one only in `version` and `sha256`; structure validated           | Linux, `update.mjs`                  |
| `ruby -c` syntax                                                                                      | Linux                                |
| Newer-or-equal semantic version, matching digest for the same version, remote re-check, no force push | Linux, `commit.mjs`                  |
| Remote cask serves the release version and digest                                                     | Linux, `verify.mjs`                  |
| `brew audit --cask --strict`, `brew fetch` checksum, install, bundle version                          | macOS only, `homebrew-verify.yml`    |

- Concurrency serializes runs but does not guarantee release order. Before every push, `commit.mjs` fetches the live tap and re-applies the update on top of it. A stale or duplicate run is rejected or becomes a no-op, a changed digest for the same version is rejected, and a rejected push is retried on the new remote state up to three times.
- Trust is granted only to `dayctl/tap/dayctl`, never globally.
- `HOMEBREW_TAP_TOKEN` is a fine-grained token owned by `dayctl`, scoped to `dayctl/homebrew-tap` with **Contents: read and write**. The default `GITHUB_TOKEN` only reads the public release.
- The cask keeps `auto_updates true` next to dayctl's updater. It never removes quarantine attributes.

A GitHub release is not a successful distribution until the remote cask serves its version and digest. Check:

1. `gh release view vX.Y.Z --repo dayctl/dayctl --json assets` lists the nine [assets](#distribution).
2. `latest.json` has the tag's version and release URLs.
3. `node scripts/homebrew/verify.mjs vX.Y.Z` prints the expected version and digests from the remote tap.
4. After `brew update && brew upgrade --cask --greedy dayctl/tap/dayctl`, `/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' /Applications/dayctl.app/Contents/Info.plist` prints the version.

### Manual recovery

Recovery needs no GitHub runner. Clone the tap and dry run, which applies the same validation as CI and prints the cask diff:

```sh
git clone https://github.com/dayctl/homebrew-tap.git /tmp/dayctl-tap
GITHUB_TOKEN="$(gh auth token)" ./deploy homebrew vX.Y.Z /tmp/dayctl-tap
```

Add `--apply` to edit the local checkout, review `git diff`, then commit and push yourself. `TAP_DIRECTORY=/tmp/dayctl-tap node scripts/homebrew/commit.mjs` does the same with the remote re-check; it runs `git reset --hard` in that checkout, so use it only on a throwaway clone. Never rebuild or replace a published release to recover its cask.

## First Homebrew release

A tap without `Casks/dayctl.rb` (for example one holding only `README.md`) gets one from the first published release, with the SHA-256 of the downloaded DMG. The `dayctl/homebrew-tap` repository must exist and `HOMEBREW_TAP_TOKEN` must be able to push to it.

`homebrew-verify.yml` reads the release tag from the publication run's title, waits up to a minute for the tap to serve that version, and only then audits, fetches and installs. A run that names no stable tag fails.

## Production database check

Never run automated tests against the real database. Quit dayctl first, then back up and inspect read-only:

```sh
DB="$HOME/Library/Application Support/app.dayctl.calendar/dayctl.sqlite3"
mkdir -p ~/dayctl-backups
sqlite3 "file:$DB?mode=ro" ".backup $HOME/dayctl-backups/dayctl-$(date +%Y%m%d-%H%M%S).sqlite3"
sqlite3 "file:$DB?mode=ro" "PRAGMA user_version; PRAGMA integrity_check; SELECT COUNT(*) FROM events; SELECT COUNT(*) FROM sync_outbox;"
```

`user_version` must not exceed the number of files in `src-tauri/migrations`. A higher value means a newer build wrote the file, and older builds refuse it by design ([database](database.md#migrations)). Do not edit `user_version`, and do not start dayctl until you are ready for it to migrate and synchronize.
