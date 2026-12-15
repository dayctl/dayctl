# Release

## Changelog

- Root `CHANGELOG.md` is source of truth. `scripts/release/changelog.mjs` strictly parses its supported headings and entry grammar for build generation, release preparation and release validation. Parsing accepts historical version headings with or without an ISO date; serialization writes version-only headings and preserves the release notes.
- Vite embeds released sections as typed virtual application data. Unreleased entries never enter the runtime bundle; no runtime filesystem or network access is used.
- `pnpm release:prepare patch|minor|major` validates current version sources, moves completed Unreleased entries, updates the application manifests, Yellowey's Cargo lock entry and the iOS XcodeGen/plist version fields, then runs `pnpm check`. It also records unreleased migrations in the [migration manifest](database.md#published-migration-history). Dry-run reports the proposed version and changed files without writing. Failed checks restore touched files only. CI runs the patch dry-run as a non-publishing candidate check.
- The SHA-pinned Tauri Action accepts `releaseBody` and `uploadUpdaterJson`; release automation supplies only selected version entries, then checks draft release text and `latest.json` version and notes. The draft stays unpublished until reviewed and manually published.

## Repository workflow

Use short-lived branches and pull requests into `main`. Require CI check contexts `CI / checks` and `CI / dependency-review`. Review dependency updates normally; Dependabot creates pull requests only and never auto-merges. Keep signing and Homebrew credentials out of CI and test jobs.

Recommended repository settings: require pull requests for `main` with zero required approving reviews for this solo-maintainer project; require the `CI / checks` and `CI / dependency-review` status contexts; block force-push and branch deletion; protect `v*` tags from update/deletion; restrict Actions permissions to read by default; require an explicit maintainer action to publish a draft release. Enable the dependency graph and Dependabot alerts. Dependency Review Action works on public repositories; private repositories need GitHub Advanced Security. Enable secret scanning/push protection and CodeQL default setup only when available for this repository/plan. GitHub supports CodeQL analysis for JavaScript/TypeScript, Rust and GitHub Actions, but enabling default setup, secret scanning and any private-repository security features still requires repository/account settings. Do not treat this documentation as proof those settings are active.

## Prepare and publish

1. Confirm `main` clean and synchronized with `origin/main`; finish Unreleased changelog entries.
2. Run `./deploy release patch|minor|major`. Review proposed files and confirm. Existing `scripts/release/prepare.mjs` updates version metadata and changelog, then runs `pnpm check`; it does not stage or commit files.
3. Review and commit prepared release metadata with the intended change. Push the branch through normal pull-request policy.
4. After the exact `main` commit has successful CI, run `./deploy build` and inspect the unsigned local app/DMG if desired.
5. On clean `main`, run `./deploy release tag`. It verifies version files, notes, local release-grade validation, exact-commit CI and tag absence before asking to create and push the annotated tag.
6. Release workflow validates the tag against `main` and exact-SHA CI, verifies signing configuration, repeats release-equivalent checks, and builds the universal signed release into a GitHub draft. Review DMG, updater archive/signatures, `latest.json`, release notes and release identity. Publish draft manually. Only then Homebrew workflow updates the tap.

Local release-equivalent builds are unsigned/ad-hoc validation artifacts. They verify binary architectures, bundle metadata, licenses, and DMG integrity; they do not verify production updater signatures or notarization. Never copy updater signing keys into a local workspace.

## Recovery

CI checks an isolated committed SHA, never dirty files. The release workflow uses the tag commit and requires a successful `push` run of `.github/workflows/ci.yml` for that exact SHA on `main`. Failed, pending, skipped, cancelled, inaccessible or unrelated runs do not count. Draft creation is automated; publication is manual.

Inspect remote state before acting:

```sh
git ls-remote --tags origin "refs/tags/vX.Y.Z"
gh release view vX.Y.Z --json tagName,isDraft,isPrerelease,publishedAt,url
```

Never move, delete or overwrite a version tag. If a tag exists and its commit cannot produce a good build, fix `main` and release a new patch version. Rerun a failed workflow only when the tagged commit already contains the fix. License generation reads the production bundle, so the frontend build must run before `pnpm licenses:generate` and before Rust build scripts.

## In-app updates

- `app/updates` owns stable-version policy, update state, six-hour scheduling and install coordination. `platform/tauri` owns updater resources and native lifecycle commands. The app-info IPC command supplies the native platform; browser previews and mobile builds never check for updates.
- Automatic patch downloads default on and are persisted in preferences. Installation remains deferred until the custom Yellowey Quit action (`Cmd+Q`) when no editor, database operation, or calendar gesture is active. The app operation lock blocks new database writes and gestures from the final safety check through installation. Minor and major updates require download approval and an explicit Install and restart action.
- Tauri 2.14.1 retains each update and downloaded payload as native resources. The manager closes discarded resources; a download does not survive process restart. A failed operation clears the candidate so Settings can retry.
- The updater uses the stable GitHub Releases `latest.json` endpoint and the universal macOS artifact for both Apple Silicon and Intel. GitHub's stable endpoint serves the latest published release, not drafts. If a minor or major supersedes an older patch release, Yellowey classifies the newer release as approval-required and never installs it silently.
- Releases require `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Tauri updater signatures authenticate update archives; they are separate from Apple Developer ID signing and notarization. Ad-hoc signing does not remove Gatekeeper warnings for downloaded apps.
- Tauri/Tao's macOS delegate has no `applicationShouldTerminate` interception; `applicationWillTerminate` occurs after termination. The controlled update-on-quit path therefore applies to Yellowey's custom application-menu Quit action and `Cmd+Q`. Dock Force Quit, system shutdown, and other OS termination requests use normal termination and may skip the update.
- Generate updater signing material once, keep the private key and password only in GitHub Actions secrets with a secure backup. A key rotation needs a migration release signed by the old key.

## Homebrew

Publishing a stable Yellowey GitHub release updates `yllwey/homebrew-tap/Casks/yellowey.rb`. Drafts and prereleases are ignored. Publication runs on a Linux runner (`homebrew.yml`); macOS-only checks run separately (`homebrew-verify.yml`).

| Check                                                                                               | Where                             |
| --------------------------------------------------------------------------------------------------- | --------------------------------- |
| Stable tag format, published non-draft release, exactly one DMG, canonical download URL             | Linux, `update.mjs`               |
| DMG download hashed and compared with GitHub's digest and size                                      | Linux, `update.mjs`               |
| Generated cask differs only in `version` and `sha256`; structure, URL, version and digest validated | Linux, `update.mjs`               |
| `ruby -c` syntax                                                                                    | Linux                             |
| Monotonic version (semver), same-version digest match, remote re-check before push, no force push   | Linux, `commit.mjs`               |
| Remote cask serves release version and digest after push                                            | Linux, `verify.mjs`               |
| `brew audit --cask --strict`, `brew fetch` checksum, install and `CFBundleShortVersionString`       | macOS only, `homebrew-verify.yml` |

Casks cannot be audited or installed on Linux, so those checks stay macOS-only. A macOS capacity failure fails only the verify workflow; it cannot stop publication. Trust is granted only to `yllwey/tap/yellowey`, never globally.

Configure `HOMEBREW_TAP_TOKEN` as a Yellowey repository Actions secret: a fine-grained token with `yllwey` as resource owner, scoped only to `yllwey/homebrew-tap`, **Contents: read and write**. The default `GITHUB_TOKEN` only reads Yellowey's public release. Concurrency serializes runs but does not guarantee release order; an older tag, stale manual dispatch or duplicate run is rejected or a no-op because the live tap is re-read before every push.

The cask keeps `auto_updates true` alongside Yellowey's Tauri updater. The cask never removes quarantine attributes.

### Manual recovery without GitHub runners

Clone the tap, then dry-run (the default), which uses the same validation as CI and prints the cask diff:

```sh
git clone https://github.com/yllwey/homebrew-tap.git /tmp/yellowey-tap
GITHUB_TOKEN="$(gh auth token)" ./deploy homebrew v0.2.2 /tmp/yellowey-tap
```

Add `--apply` to edit the local checkout, review `git diff`, then commit and push yourself (or run `TAP_DIRECTORY=/tmp/yellowey-tap node scripts/homebrew/commit.mjs`, which re-checks the remote and never force-pushes; it runs `git reset --hard` in that checkout, so only point it at a throwaway clone).

### Release verification

A GitHub release is not a successful distribution until all of these hold:

1. `gh release view vX.Y.Z --repo yllwey/yellowey --json assets,isDraft,isPrerelease` lists the DMG, `.app.tar.gz`, `.sig` and `latest.json`.
2. `latest.json` version equals the tag and its platform URLs point at the release.
3. `node scripts/homebrew/verify.mjs vX.Y.Z` prints the expected version and digest from the remote cask.
4. After `brew update && brew upgrade --cask yellowey`, `/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' /Applications/yellowey.app/Contents/Info.plist` prints the version.

### Production database check (read-only, manual)

Never run automated tests against the real database. Quit Yellowey first so no write is in flight, then:

```sh
DB="$HOME/Library/Application Support/app.yellowey.calendar/yellowey.sqlite3"
mkdir -p ~/yellowey-backups
sqlite3 "file:$DB?mode=ro" ".backup $HOME/yellowey-backups/yellowey-$(date +%Y%m%d-%H%M%S).sqlite3"
sqlite3 "file:$DB?mode=ro" "PRAGMA user_version; PRAGMA integrity_check; SELECT COUNT(*) FROM events; SELECT COUNT(*) FROM sync_outbox;"
```

`user_version` must be at most the schema count in `src-tauri/migrations` (16 for v0.2.2). A higher number means a newer build wrote the file; an older build then reports "created by a newer version" and refuses to open it by design. Do not edit `user_version`. Do not launch Yellowey until you are ready for it to migrate and sync. Production (`app.yellowey.calendar`) and development (`app.yellowey.calendar.test`) identifiers keep separate data directories and Keychain namespaces.

## Signing

Releases are currently not signed with a Developer ID or notarized. `src-tauri/tauri.macos.conf.json` sets `bundle.macOS.signingIdentity` to `-` (ad-hoc), so Tauri signs the `.app` before the updater archive and its signature are produced. Ad-hoc signing makes the bundle structurally valid (`codesign --verify --deep --strict --verbose=2`) but does not satisfy Gatekeeper or notarization. A future Developer ID build overrides it with the `APPLE_SIGNING_IDENTITY` environment variable and adds notarization credentials; neither is required today. Never modify artifacts after signing. Verify natively after every packaging change: `codesign -dv`, `lipo -archs`, bundle identifier, DMG `hdiutil verify`, and that the Keychain-backed Google account still loads.

## GitHub security settings

Keep repository default workflow permissions read-only. Grant `contents: write` only to the signed-draft job and scope the Homebrew token to `yllwey/homebrew-tap`. Protect `.github/workflows/**` changes through normal PR review and CI. Dependabot opens weekly npm, Cargo and Actions update PRs; all use the same `checks` CI job. The GitHub secret scanner, dependency review alerts and CodeQL alerts need feature availability and settings in the repository's Security tab; check that each is enabled before claiming coverage.
