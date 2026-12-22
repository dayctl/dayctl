# Release

## Changelog

`CHANGELOG.md` is the source of truth. `scripts/release/changelog.mjs` parses its headings and entries for the build, release preparation and release validation. Vite embeds released sections as application data; Unreleased entries never enter the bundle.

`pnpm release:prepare patch|minor|major` validates the version sources, moves completed Unreleased entries under the new version, updates the application manifests, dayctl's Cargo lock entry and the iOS version fields, records unreleased migrations in the [migration manifest](database.md#published-migration-history), then runs `pnpm check`. A dry run reports the proposed version and files without writing. If a check fails, only the files it touched are restored. CI runs the patch dry run as a candidate check.

## Repository workflow

Use short-lived branches and pull requests into `main`. CI requires the `CI / checks` and `CI / dependency-review` contexts. Dependabot opens pull requests and never merges them. Keep signing and Homebrew credentials out of CI and test jobs.

Recommended repository settings (not verified by this document): require pull requests for `main`, require both CI contexts, block force pushes and branch deletion, protect `v*` tags from update and deletion, default Actions permissions to read, and require a maintainer to publish a draft release. Enable the dependency graph and Dependabot alerts. Enable secret scanning and CodeQL only where the plan supports them, and check the Security tab before claiming coverage.

## Publishing a release

1. Confirm `main` is clean and synchronized with `origin/main`, and finish the Unreleased changelog entries.
2. Run `./deploy release patch|minor|major`, review the proposed files and confirm. The command does not stage or commit.
3. Commit the prepared metadata and merge it through the normal pull request flow.
4. After the exact `main` commit passes CI, optionally run `./deploy build` and inspect the local app and DMG.
5. On clean `main`, run `./deploy release tag`. It verifies the version files, notes, local validation, exact-commit CI and tag absence, then asks before it creates and pushes the annotated tag.
6. The release workflow validates the tag and exact-commit CI on Linux, then builds the signed universal release once on macOS into a GitHub draft and verifies the uploaded files. If verification or publication workflow steps fail, rerun the same tag workflow; it reuses that tag's draft and replaces same-name assets before verification.
7. Review the DMG, updater archive and signature, `latest.json`, notes and release identity. Publish the draft manually. Publishing starts the Homebrew workflow.

A CI run counts only if it is a successful `push` run of `ci.yml` for the exact tagged SHA on `main`. Failed, pending, skipped, cancelled, inaccessible or unrelated runs do not count. The aggregate `checks` job fails unless every required job succeeded, so a skipped job fails the run.

## Release workflow

```text
tag push ─► validate (Linux, no secrets in build steps)
              tag format, 6-file version agreement, changelog notes,
              tag = triggering commit and in main history, migration history,
              exact-commit CI success, tag not yet published, signing config present
          ─► signed-draft (one macOS job)
              restore pnpm store, Cargo registry and pinned license tools
              pnpm build + licenses:generate   (no secrets)
              tauri build, universal, signed once, upload draft   (secrets)
              verify the uploaded draft bytes
          ─► manual publication ─► Homebrew cask (Linux) ─► Homebrew verify (macOS)
```

The release does not repeat the Vitest, Rust, license-policy or WebKit suites. They ran on the exact commit in `main` CI, and `require-ci.mjs` refuses the release unless that run succeeded. `./deploy build` stays the independent local release-equivalent check, and `./deploy release tag` still requires its record.

### Trust model

- The `validate` job holds no build tooling. The macOS job exposes signing secrets only to the Tauri step. Dependency installation, caching, the frontend build and license generation run before it, with no secrets in the environment, and Tauri skips its own `beforeBuildCommand` so no Node tooling runs with them.
- Caches are keyed by lockfile or toolchain fingerprint. Caches written by pull requests are invisible to `main` and tags. Compiled output (`target/`) is never restored for a release, so the signed binary comes from a clean compile of locked sources. Cached license tools are reused only when their recorded SHA-256 matches. That detects corruption, not a hostile cache writer, because the record lives in the same cache; the pinned tools run before any secret is present, and a mismatch reinstalls the pinned versions.
- Tag, version and notes are validated in `validate` and again in the build job before the draft is created.

### Draft verification

`verify-release.mjs` downloads the updater archive and DMG once each and fails the job unless all of this holds:

- Four expected assets exist exactly once, are `uploaded`, have non-zero sizes and a GitHub SHA-256 digest; downloaded bytes match both.
- `latest.json` has the tag's version and notes, canonical asset URLs for both macOS architectures and the same signature as the `.sig` asset.
- The Ed25519 updater signature, including its trusted comment, verifies the archive bytes against the public key embedded in `tauri.macos.conf.json` (`node:crypto` only; no signing key is involved).
- The archive has the license resources. The DMG mounts and its `dayctl.app` has identifier `app.dayctl.calendar`, the tagged version, executable `dayctl`, arm64 and x86_64, passes `codesign --verify --deep --strict` and has the license resources.

A failed check fails the workflow, and the draft stays unpublished. A same-tag retry is safe because the pinned Tauri action finds the existing draft and replaces same-name assets. Never rerun after publication; published releases are immutable. If the tagged commit contains a build defect, release a new patch version.

### Timings

The `signed-draft` job writes a step summary with queue and step durations. For earlier runs: `gh run view <id> --json jobs`. Release timings are measured only by a real release; nothing else exercises the macOS runner configuration and signing secrets.

### Not repeated, and limits

- Not repeated in the release: lint, formatting, TypeScript, Vitest, Rust fmt/clippy/tests, license policy and WebKit tests (covered by exact-commit CI); a second unsigned universal build; a second Vite build.
- Limits: the Ed25519 check proves the archive matches the key, not that the key is the one clients trust beyond the embedded public key; Developer ID signing and notarization are not provided; a runner or GitHub API outage fails the release closed and needs a rerun.

Release tags are immutable. Never move, delete or overwrite one. If a tagged commit cannot produce a good build, fix `main` and release a new patch version. Rerun a failed workflow only when the tagged commit already contains the fix. Inspect remote state before acting:

```sh
git ls-remote --tags origin "refs/tags/vX.Y.Z"
gh release view vX.Y.Z --json tagName,isDraft,isPrerelease,publishedAt,url
```

Never copy updater signing keys into a local workspace.

## Signing and updates

Four mechanisms are separate:

| Mechanism                         | Proves                                                 | Status                                                                         |
| --------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Homebrew SHA-256                  | The DMG is the file the cask names                     | Enforced by Homebrew                                                           |
| Tauri updater signature           | An update archive was signed with dayctl's updater key | Enforced by the app                                                            |
| macOS code signature              | The app bundle is intact and has a stable identity     | Ad-hoc signing configured for future builds; published releases do not have it |
| Apple notarization and Gatekeeper | Apple scanned a Developer ID signed app                | Not provided                                                                   |

- Releases require `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Keep them only in GitHub Actions secrets with a secure backup. Rotating the key needs a migration release signed by the old key.
- `src-tauri/tauri.macos.conf.json` sets `bundle.macOS.signingIdentity` to `-`, so Tauri signs the `.app` ad hoc before it creates the updater archive and signature. Never modify artifacts after signing. Ad-hoc signing does not satisfy Developer ID requirements, notarization or Gatekeeper, and the app still needs **Open Anyway** on first launch.
- An arm64 build with this setting passes `codesign --verify --deep --strict --verbose=2`. A universal build, the updater archive, DMG integrity and Keychain access with an ad-hoc signed bundle are pending native verification.
- A future Developer ID build overrides the identity with `APPLE_SIGNING_IDENTITY` and adds notarization credentials. The current process does not require Apple credentials.

`./deploy build` creates local unsigned or ad-hoc artifacts and verifies architectures, bundle metadata, licenses and DMG integrity. It does not verify production updater signatures or notarization.

In-app updates:

- `app/updates` owns the stable-version policy, update state, six-hour schedule and install coordination. `platform/tauri` owns updater resources and native lifecycle commands. Browser and mobile builds never check for updates.
- Automatic patch downloads are on by default. Installation waits for the dayctl Quit action (`Cmd+Q`) when no editor, database operation or calendar gesture is active; the app operation lock blocks new writes and gestures from the final check through installation. Minor and major updates need download approval and an explicit **Install and restart**.
- The updater reads `latest.json` from the latest published GitHub release (never drafts) and uses the universal artifact for Apple Silicon and Intel. A newer minor or major release always needs approval, even if it supersedes an older patch.
- Tauri retains each update and its payload as native resources. A download does not survive a restart, and a failed operation clears the candidate so Settings can retry.
- Tao has no hook to intercept termination, so update-on-quit applies only to the Quit action and `Cmd+Q`. Dock Force Quit, shutdown and other system terminations skip the update.

## Homebrew

Publishing a stable release updates `Casks/dayctl.rb` in `dayctl/homebrew-tap`. Drafts and prereleases are ignored.

`homebrew.yml` publishes from a pinned Linux runner on `release: published` and manual `workflow_dispatch` with a `tag` input. `homebrew-verify.yml` runs the macOS-only checks separately, so macOS runner capacity can never block publication. A failure there is reported on its own.

| Check                                                                                                 | Where                                |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Stable tag format, published non-draft release, one universal DMG, canonical URL                      | Linux, `scripts/homebrew/update.mjs` |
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

1. `gh release view vX.Y.Z --repo dayctl/dayctl --json assets` lists the DMG, `.app.tar.gz`, `.sig` and `latest.json`.
2. `latest.json` has the tag's version and release URLs.
3. `node scripts/homebrew/verify.mjs vX.Y.Z` prints the expected version and digest from the remote tap.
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
