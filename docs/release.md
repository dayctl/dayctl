# Release

The `./deploy` command is the release interface used throughout this document; see [its full command reference](development.md#repository-tooling) for what each subcommand does and does not do.

## Changelog

`CHANGELOG.md` is the source of truth. `scripts/release/changelog.mjs` parses its headings and entries for the build, release preparation and release validation. Vite embeds released sections as application data; Unreleased entries never enter the bundle.

`pnpm release:prepare patch|minor|major` validates the version sources, moves completed Unreleased entries under the new version, updates the application manifests, dayctl's Cargo lock entry and the iOS version fields, and records unreleased migrations in the [migration manifest](database.md#published-migration-history). It checks the migration history first and the written version and notes last. If that validation fails, only the files it touched are restored. A dry run reports the proposed version and files without writing. Preparation does not run the test suites: the release pull request does.

## Repository workflow

Use short-lived branches and pull requests into `main`. `ci.yml` has no aggregating job, so the branch ruleset must require all four of its jobs as separate status contexts: `dependency-review`, `frontend`, `native`, `browser`. Dependabot opens pull requests and never merges them. Keep signing and Homebrew credentials out of CI and test jobs.

Recommended repository settings (not verified by this document): require pull requests for `main`, require the `dependency-review`, `frontend`, `native` and `browser` status contexts, block force pushes and branch deletion, protect `v*` tags from update and deletion, default Actions permissions to read, and require a maintainer to publish a draft release. Enable the dependency graph and Dependabot alerts. Enable secret scanning and CodeQL only where the plan supports them, and check the Security tab before claiming coverage.

## Publishing a release

1. Confirm `main` is clean and synchronized with `origin/main`, and finish the Unreleased changelog entries.
2. Run `./deploy release patch|minor|major`, review the proposed files and confirm. The command does not stage or commit.
3. Commit the prepared metadata and merge it through the normal pull request flow.
4. Wait until CI on `main` succeeds for the exact merged commit. The release workflow refuses a tag whose CI is still running.
5. On clean `main`, run `./deploy release tag`. It verifies the version files, notes, the migration history, exact-commit CI and tag absence, then asks before it creates and pushes the annotated tag.
6. The release workflow validates the tag and exact-commit CI on Linux, builds the signed Apple Silicon and Intel releases in parallel on macOS, then assembles one GitHub draft and verifies the uploaded files. See [failed releases](#failed-releases) before rerunning.
7. Confirm the whole workflow run succeeded, review the DMGs, updater archives and signatures, `latest.json`, notes and release identity, and publish the draft manually. Publishing starts the Homebrew workflow.

A CI run counts only if it is a successful `push` run of `ci.yml` for the exact tagged SHA on `main`. Failed, pending, cancelled, inaccessible or unrelated runs do not count. `ci.yml` runs its full, unconditional job set on every trigger — pull request or push alike, regardless of the diff — so a `main` CI run is always complete; each of its four jobs is independently required, and none is ever expected to be skipped.

A pull request run does not count, even when a squash or rebase merge produces the same files. Pull request CI tests a temporary merge commit that the run does not record, so its result cannot be tied to the released source without extra bookkeeping. The run on `main` needs none.

## Distribution

| Architecture  | Rust target            | Asset suffix | Updater platform |
| ------------- | ---------------------- | ------------ | ---------------- |
| Apple Silicon | `aarch64-apple-darwin` | `aarch64`    | `darwin-aarch64` |
| Intel         | `x86_64-apple-darwin`  | `x64`        | `darwin-x86_64`  |

`scripts/release/macosArtifacts.mjs` is the only definition of targets and asset names; the workflow matrix, verification and Homebrew read it. A release has exactly nine assets:

- `dayctl_VERSION_aarch64.dmg`, `dayctl_VERSION_x64.dmg`
- `dayctl_VERSION_aarch64.app.tar.gz` and `.sig`, `dayctl_VERSION_x64.app.tar.gz` and `.sig`
- `dayctl_VERSION_universal.app.tar.gz` and `.sig`
- `latest.json`

### Migration from universal builds

dayctl 0.2.6 and earlier ask the updater for the single platform `darwin-universal`, whatever the Mac. Without that key they stop receiving updates, so every release carries a universal updater archive under it. It is not a third compile: the assembly job joins the two built executables with `lipo`, signs the bundle ad hoc and signs the archive with the updater key. There is no universal DMG.

Later builds do not override the updater target. The pinned updater (2.14.1) looks up `darwin-<arch>-app`, then `darwin-<arch>`, where `<arch>` is the architecture of the running executable. A universal install therefore moves to the bridge release first and to a single-architecture build at the release after it. An Intel build, or a universal app forced to open with Rosetta, running on Apple Silicon reports `x86_64` and stays on Intel builds; reinstalling the Apple Silicon DMG or cask fixes it.

Keep the bridge for as long as installs of 0.2.6 or earlier must be able to update. Removing it strands them without an error message about the cause.

Releases up to 0.2.6 keep their universal DMG and stay installable. A universal cask moves to split downloads on the first split release and never moves back.

## Release workflow

```text
tag push ─► validate (Linux)
              tag format, 6-file version agreement, changelog notes,
              tag = triggering commit and in main history, migration history,
              exact-commit CI success, tag not yet published, signing config present
          ─► build-aarch64 ─┐ (parallel macOS jobs, read-only token)
          ─► build-x64     ─┤  pnpm build + licenses:generate, tauri build,
                            │  verify DMG and updater archive, record provenance
          ─► signed-draft ◄─┘ (one macOS job, the only one that can write)
              universal updater bridge, one latest.json, upload draft,
              download and verify every uploaded byte
          ─► manual publication ─► Homebrew cask (Linux) ─► Homebrew verify (macOS)
```

A failed, cancelled or skipped build skips the assembly job. Each architecture job builds the frontend and license resources itself. In the 0.2.6 release that step took 53 seconds, which is less than the queue, checkout and artifact transfer a shared job would add before the builds could start.

Both targets build on the `xcode-27` arm64 image; Intel is cross-compiled, as the universal build was. The image has no Intel variant.

The release does not repeat the Vitest, Rust, license-policy or WebKit smoke suites. They ran on the exact commit in `main` CI, and `require-ci.mjs` refuses the release unless that run succeeded.

### Trust model

- The `validate` job holds no build tooling. Updater signing secrets are exposed only to the Tauri build step and the bridge step. Dependency installation, caching, the frontend build and license generation have no secrets, and Tauri skips its own `beforeBuildCommand`.
- Build jobs have a read-only token. Only `signed-draft` has `contents: write`.
- Caches are keyed by lockfile or toolchain fingerprint. Caches written by pull requests are invisible to `main` and tags. Compiled output (`target/`) is never restored for a release. Cached license tools are reused only when their recorded SHA-256 matches, which detects corruption, not a hostile cache writer.
- Each build records repository, commit, tag, target, workflow run and the size and SHA-256 of its files. Assembly rejects files from another commit, tag, run or target, and any missing or extra file.

### Draft verification

`collectArtifacts.mjs` checks each build before it leaves its job. `verify-release.mjs` downloads all nine uploaded assets and fails the run unless all of this holds:

- Exactly those assets exist, are `uploaded`, match GitHub's size and SHA-256 digest, and are byte-identical to the staged files.
- Each updater signature, including its trusted comment, verifies against the public key in `tauri.macos.conf.json`.
- Each updater archive holds only regular files and directories under `dayctl.app`, with no duplicates, traversal, links or trailing data. It is read in memory with size and member limits and written only after those checks.
- Each DMG passes `hdiutil verify`. Every application, from a DMG or an archive, has identifier `app.dayctl.calendar`, the tagged version, the single regular executable `dayctl` with exactly the expected architectures, a strict code signature and the five license resources.
- For each architecture the executable in the DMG and in the updater archive are byte-identical. Tauri signs the bundle once and packages that bundle twice.
- `latest.json` has the tag's version and notes, exactly the expected platform keys, and for each the matching archive URL and signature.

A failed check fails the workflow. GitHub cannot stop a maintainer from publishing the draft by hand, so publish only after a green run.

### Failed releases

- **A build failed or was cancelled:** use **Re-run failed jobs**. The successful build's files are reused only within the same run, and assembly checks their hashes, signatures and bundles again.
- **Assembly or verification failed:** rerun the job. It reuses the tag's draft, deletes all its assets and uploads the staged set again.
- **Build files expired** (kept 7 days): use **Re-run all jobs**.
- **Published release:** never rerun. Release a new patch version.

### Timings

`signed-draft` writes a step summary with queue and step durations for all jobs, and each build writes its executable, DMG and archive sizes. The split workflow has not run on GitHub yet, so there is no measured release time for it. For comparison, the 0.2.6 universal release spent 302 s installing license tools with a cold cache, 53 s on the frontend and licenses, and 739 s in the build and upload step.

### Local measurements

Apple Silicon workstation, ad hoc signing, disposable updater key, empty Cargo target directory, other work loading the machine. These are not GitHub runner times. The universal column is the published 0.2.6 release, and its application size is a local 0.2.6 build.

| Size in bytes   | Universal 0.2.6 | Apple Silicon |      Intel |
| --------------- | --------------: | ------------: | ---------: |
| Executable      |      26,792,624 |    12,538,560 | 14,194,720 |
| DMG             |      14,975,837 |     8,304,599 |  8,905,745 |
| Updater archive |      14,092,735 |     7,264,354 |  7,825,012 |

The universal bridge archive is 13,512,982 bytes. Building took 299 s for Apple Silicon and 333 s for Intel, run one after the other, after 41 s for the frontend and licenses. Creating the bridge took 2 s and verifying all nine files 10 s.

The tag of a published release is immutable. Never move, delete or overwrite it; fix `main` and release a new patch version instead. Rerun a failed workflow only when the tagged commit already contains the fix. Inspect remote state before acting:

```sh
git ls-remote --tags origin "refs/tags/vX.Y.Z"
gh release view vX.Y.Z --json tagName,isDraft,isPrerelease,publishedAt,url
```

A version whose release was never published can be tagged again after its fix is merged, because no installation or cask refers to it. Confirm that `gh release view` reports no release or only a draft and that no release run is active, delete the tag locally and on GitHub, then run `./deploy release tag` on the new `main` commit once its CI succeeds. Never do this after publication.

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
- Keychain access across ad-hoc signed updates has not been verified natively.
- A future Developer ID build overrides the identity with `APPLE_SIGNING_IDENTITY` and adds notarization credentials. The current process does not require Apple credentials.

`pnpm tauri build --target <target> --bundles app,dmg --config '{"bundle":{"createUpdaterArtifacts":false}}'` (see [development](development.md#packaging-one-architecture)) creates a local unsigned or ad-hoc artifact for one architecture; inspect its architecture, bundle metadata, code signature and licenses manually as shown there. It does not create updater archives or verify notarization — only the release workflow does that, for both architectures, signed.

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
