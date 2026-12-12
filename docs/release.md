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

Publishing a stable Yellowey GitHub release updates `yllwey/homebrew-tap/Casks/yellowey.rb`. Drafts and prereleases are ignored. Maintainers can recover by running the **Homebrew cask** workflow with the published `vMAJOR.MINOR.PATCH` tag.

Configure `HOMEBREW_TAP_TOKEN` as a Yellowey repository Actions secret. Use a fine-grained token with `yllwey` as resource owner, scoped only to `yllwey/homebrew-tap`, with **Contents: read and write** permission. The workflow uses the repository `GITHUB_TOKEN` only to read Yellowey's public release and uses the dedicated token to check out and push the tap. Do not use the default `GITHUB_TOKEN` for cross-repository writes.

The updater verifies the published release and universal DMG, hashes the downloaded asset, rejects stale versions, and changes only the cask version and checksum. Workflow concurrency serializes updates; pushes are fast-forward only. No credentials are needed for local cask fixture tests.

The cask retains its existing `auto_updates true` setting alongside Yellowey's Tauri updater. Both update paths remain available under the current distribution policy.

## GitHub security settings

Keep repository default workflow permissions read-only. Grant `contents: write` only to the signed-draft job and scope the Homebrew token to `yllwey/homebrew-tap`. Protect `.github/workflows/**` changes through normal PR review and CI. Dependabot opens weekly npm, Cargo and Actions update PRs; all use the same `checks` CI job. The GitHub secret scanner, dependency review alerts and CodeQL alerts need feature availability and settings in the repository's Security tab; check that each is enabled before claiming coverage.
