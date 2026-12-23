# Development

## Requirements

| Tool        | Version |
| ----------- | ------- |
| Node.js     | 24.24.0 |
| pnpm        | 12.25.1 |
| Rust        | 1.97.1  |
| Xcode       | 27      |
| cargo-deny  | 0.20.2  |
| cargo-about | 0.9.3   |

The repository pins Node.js, pnpm, and Rust versions in `.node-version`, `package.json`, and `rust-toolchain.toml`.

Install Node.js through your version manager, Rust through rustup, and Xcode 27 before building the macOS application (`sudo xcode-select --switch /Applications/Xcode.app`). iOS and Android targets are opt-in.

## Setup

```sh
git clone https://github.com/dayctl/dayctl.git
cd dayctl

corepack enable
pnpm install --frozen-lockfile
```

Install the license tools:

```sh
cargo install cargo-deny --version 0.20.2 --locked
cargo install cargo-about --version 0.9.3 --features cli --locked
```

Release validation builds both macOS architectures:

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
```

Check the environment and install the repository's pre-push hook:

```sh
./deploy doctor
./deploy hooks install
```

## Running the application

Start dayctl with a separate development identifier:

```sh
pnpm tauri dev --config '{"identifier":"app.dayctl.calendar.test"}'
```

For frontend development without the native application:

```sh
pnpm dev
```

### Development data

dayctl uses its application identifier to determine the native data directory and Keychain service.

| Environment | Identifier                 |
| ----------- | -------------------------- |
| Production  | `app.dayctl.calendar`      |
| Development | `app.dayctl.calendar.test` |

Use the development identifier to keep test data separate from your installed application.

For synchronization tests, use a dedicated Google test account and calendars. Separate application identifiers do not isolate changes made to the same remote Google Calendar.

See [Google Calendar configuration](google-calendar.md) for OAuth setup.

### Packaging

`pnpm tauri dev` and `pnpm tauri build` target the host architecture. To package one architecture:

```sh
pnpm tauri build --target x86_64-apple-darwin --bundles app,dmg --config '{"bundle":{"createUpdaterArtifacts":false}}'
```

The output is in `src-tauri/target/<target>/release/bundle/`. Inspect it:

```sh
APP=src-tauri/target/x86_64-apple-darwin/release/bundle/macos/dayctl.app
lipo -archs "$APP/Contents/MacOS/dayctl"
codesign --verify --deep --strict "$APP"
ls "$APP/Contents/Resources/licenses"
```

`./deploy build` does this for both architectures and keeps the results in `artifacts/<commit-sha>/aarch64/` and `x64/`. For recovering a failed release, see [release](release.md#failed-releases).

### CI

Frontend, migrations and dependency review run independently on Linux.
Rust and WebKit validation share one macOS 26 runner and a common setup.

All validation jobs must succeed before the aggregate check passes.
Release packaging uses Xcode 27.

## Checks

Run all project checks:

```sh
pnpm check
```

The pipeline runs with `CI=true` and `TZ=UTC` and covers:

- the [migration history check](database.md#published-migration-history)
- ESLint, Prettier and TypeScript
- Vitest (frontend tests, with one core left free and at most four workers)
- the frontend build, then license policy checks and resource generation (licenses are read from the production bundle, so the build must come first; `src-tauri/resources/licenses/` is ignored)
- Rust formatting, Clippy and tests
- Playwright WebKit tests

A run for a pushed commit can be limited to one group with `pnpm check <group>`: `migrations`, `frontend`, `rust` or `webkit`. A group run never writes a validation record. The browser tests start their own server on a free port, so a running development server does not block them.

Calendar screen integration tests (`src/features/calendar/*.test.tsx`) run as a separate Vitest project with a 15-second timeout; other tests keep the 5-second default. After changing date logic, also run the date tests under `TZ=Europe/Prague` and `TZ=America/Los_Angeles`.

Individual checks:

```sh
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

### Browser tests

```sh
pnpm exec playwright install webkit
pnpm test:browser
```

Browser tests use WebKit, Vite's development app, fixed dates and preferences, and in-memory repositories. They never access the native SQLite database or a Google account, and they do not cover native WKWebView behavior, trackpad momentum or iOS gestures.

Each test stubs its own `window.__TAURI_INTERNALS__.invoke` per page (`tests/browser/overlapFixture.ts`), so test data is isolated per browser context, not shared through the dev server — increasing workers would not reintroduce the cross-test data contamination that shape of fixture could otherwise cause. CI still runs each shard with `--workers=1`: two duration-balanced shards already bring WebKit validation to roughly 2.5 minutes per shard, under the 3–4 minute target, so added worker-level parallelism isn't needed to hit it, and its effect on two concurrent WebKit instances contending for CPU on the actual CI runner (not this guide's development machine) is unverified. Revisit this only with a measured reason to.

`scripts/ci/webkitShards.mjs` assigns specific files to each of the two shards, balanced by measured duration rather than Playwright's default file-count split — `sidebar-performance.pw.ts` alone is close to a third of the suite's total time, so a count-based split reliably put it in the same half as several other mid-sized files and made that shard the slow one. Regenerate the table by running `pnpm exec playwright test --project=webkit --workers=1 --reporter=json`, summing each file's test durations, and greedily rebalancing; `webkitShards.test.mjs` fails if the table and the actual `tests/browser/*.pw.ts` files fall out of sync.

### Native testing

Use the macOS application to verify behavior that browser tests cannot reproduce:

- Keyboard modes, focus, shortcuts, and command completion. After changing editor key handling, check `g`, `ga`, `gg`, invalid continuations, the pending-key timeout and Escape; that the pending-key indicator clears on completion, cancellation, focus change, mode change, save and editor close; Escape with nested pickers and Select menus in the popover and the compact sheet; Vim disabled, IME composition and repeated keys; and dirty `:q` and `:q!`.
- Trackpad gestures and event manipulation.
- Nested dialogs, menus, and editor interactions.
- Window state, application lifecycle, and native integrations.
- Synchronization, offline changes, and conflict recovery.

## Benchmarks

Recurrence expansion:

```sh
cargo test --manifest-path src-tauri/Cargo.toml \
  --release range_benchmark -- --ignored --nocapture
```

Range loading:

```sh
cargo test --manifest-path src-tauri/Cargo.toml \
  --release range_ipc_benchmark -- --ignored --nocapture
```

Sidebar and calendar rendering, in WebKit with sparse and dense fixtures (three views each):

```sh
PLAYWRIGHT_PORT=1421 TZ=UTC pnpm exec playwright test sidebar-performance --workers=1
```

The benchmark reports frame intervals, handler duration, DOM writes, observer callbacks, React commits and DOM size as `SIDEBAR_PROFILE` lines. Set `PROFILE_COMPONENTS=1` to add the components that rendered most in each scenario; this walks the fiber tree on every commit and slows the run, so use it for attribution only. It does not fail on timing. Results come from the browser, not from the native macOS web view, and from the development server unless you run it against a production build.

## Deployment tools

| Command                                            | Description                                                                                          |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `./deploy doctor`                                  | Check pinned runtimes, license tools, Xcode, SDK, both macOS targets, Git and disk space.            |
| `./deploy check`                                   | Validate the committed HEAD in an isolated worktree.                                                 |
| `./deploy build`                                   | Run checks, then build and verify both architecture `.app`s and DMGs, unsigned.                      |
| `./deploy`                                         | Require a clean tree, run `build`, then ask for confirmation before pushing the exact SHA.           |
| `./deploy status`                                  | Show the local validation record, exact-SHA CI status and tag status. Unavailable data is `unknown`. |
| `./deploy hooks install` / `uninstall`             | Manage only dayctl's `core.hooksPath` setting. Installation refuses to replace a different path.     |
| `./deploy release patch\|minor\|major`             | Prepare version files after confirmation. Does not commit, tag, push or publish.                     |
| `./deploy release tag`                             | Create and push a new version tag after local validation and exact-SHA CI succeed.                   |
| `./deploy homebrew <tag> <tap-checkout> [--apply]` | Validate a published release and show the cask diff. See [release](release.md#manual-recovery).      |
| `./deploy help`                                    | Show usage and side effects.                                                                         |

`./deploy check` and `./deploy build` snapshot HEAD into a detached worktree, so uncommitted changes are excluded and reported. The temporary checkout, home directory and test output are removed afterwards. `cargo-deny` and `cargo-about` are installed in the run's Cargo home instead of changing your global tools.

### Preflight cache

`./deploy check` keeps the pnpm store and metadata, the Corepack download, Cargo home, compiled dependencies and the browser download in `~/.cache/dayctl/preflight/<toolchain>/` (`DAYCTL_CACHE_DIR` overrides the root).

- The directory name covers the OS, architecture, Node, Rust, Xcode, SDK, license tool versions and build flags. A change starts an empty cache and deletes the old one. Lockfiles and features are tracked by pnpm and Cargo.
- The `dayctl` crate is rebuilt from the validated commit on every run.
- A license tool is reused only if it has the recorded checksum and reports the pinned version.
- While another run holds the cache, a run uses an empty temporary one.
- `./deploy build`, and therefore `./deploy` and release tags, never read the cache.

The cache is trusted as far as your user account is: a check of a commit you do not trust can write to it. Delete the directory to start over.

## Continuous integration

`ci.yml` runs the groups as separate jobs. Each job installs from the lockfiles on a fresh runner.

| Job                 | Runner | Stages                                                                     |
| ------------------- | ------ | -------------------------------------------------------------------------- |
| `migrations`        | Linux  | Migration history                                                          |
| `frontend`          | Linux  | Lint, formatting, types and Vitest                                         |
| `rust`              | macOS  | Production build, Cargo fetch, licenses, Rust formatting, Clippy and tests |
| `webkit`            | macOS  | Browser tests, in two shards                                               |
| `dependency-review` | Linux  | Pull request dependency review; included in the aggregate gate             |
| `checks`            | Linux  | Fails unless every validation and dependency review job succeeded.         |

CI caches the pnpm store by operating system, architecture, pinned Node and pnpm versions, and lockfile. It also caches the Cargo registry, pinned license tools, browser and `src-tauri/target`. License-tool keys use the host Rust and Cargo versions and do not vary with application profile flags. Compiled dependencies are saved only by `main`. GitHub does not let `main` or tags read a cache written by a pull request. The release workflow restores the pnpm store, Cargo registry and pinned license tools (`.github/actions/setup` and `.github/actions/rust`) and never compiled output; see [release](release.md#release-workflow).

`./deploy build` runs the shared checks once, then builds both unsigned architecture packages with Tauri's own frontend build skipped, because the checks already built the frontend and license resources.

Build artifacts stay in the ignored `artifacts/<commit-sha>/`. Validation records for clean commits stay in `~/.cache/dayctl/validation/`. Git hooks can be bypassed, so required remote CI remains the enforcement boundary.

See [release](release.md) for publishing and distribution.

## Troubleshooting

CI stages are named in the output. Inspect the failing stage before rerunning.

- **Toolchain error:** run `./deploy doctor` and compare your versions with the pins above.
- **License failure:** confirm the frontend build passed before `pnpm licenses:generate`, and check `scripts/licenses/`. Keep generated reports ignored.
- **Rust failure:** check `rust-toolchain.toml` and `Cargo.lock`, then run `cargo fetch --locked --manifest-path src-tauri/Cargo.toml`.
- **Native build failure:** check for missing Rust targets or the wrong Xcode selection.
- **Playwright failure on GitHub Actions:** traces and screenshots are kept for seven days and contain only fixture data.

`ubuntu-26.04`, `macos-26` and `xcode-27` are standard GitHub-hosted arm64 runner images; `.github/actionlint.yaml` lists them under `self-hosted-runner` only because actionlint's bundled catalog doesn't yet recognize these image names, not because they're custom or self-hosted infrastructure. `migrations`, `frontend`, `dependency-review` and `checks` run on `ubuntu-26.04`. Rust and WebKit validation both run on `macos-26` (currently Xcode 26.6) — neither checks the Xcode version at all (`scripts/ci/environment.mjs` only verifies it for release-equivalent validation), so CI isn't coupled to a specific Xcode release. Both architecture release builds in `release.yml` stay on `xcode-27`, since release packaging requires that exact Xcode major version.

### Runner allocation failures

A job can fail with `conclusion: cancelled`, `runner_id: 0`, no runner name, and zero steps. This means GitHub never assigned the job a runner at all — the job never started, so it's not a code, test, or toolchain failure, and rerunning the exact same commit without code changes is the correct first response, not a workflow change. The cause behind a specific occurrence (shared image demand, a transient platform issue, something else) isn't something this repository's workflow configuration can observe or control.

The `checks` job's "Diagnose unsuccessful jobs" step (`node scripts/ci/cli.mjs diagnose-run`) calls the Jobs API for the current run and names this failure mode explicitly in the step summary, instead of leaving a bare `cancelled` to be read as an ordinary failure.

## File size exceptions

ESLint warns above 200 non-blank lines in TypeScript, excluding tests and `tokens.css`. Review files over 150 lines; do not split cohesive code only to meet a number. These production files are large for a reason:

- `useCalendarGestures.ts`: one pointer state machine; splitting would share mutable gesture state across files.
- `useCalendarManipulation.ts`: one preview lifecycle around shared refs and the auto-scroll loop.
- `useCalendarCommands.ts`: the one place the command registry is assembled.
- `CalendarScreen.tsx`: composes the controllers and delegates everything else.
- `calendarSelection.ts`: one range model and its pure helpers.
- `recurrence/expand.rs`: set membership, completeness and limits form one invariant.
- `recurrence/config.rs`: writing a rule and reading it back are inverses.
- `events/series.rs`: series writes share validation and ownership checks.
- `events/series_mutation.rs`: scope validation, exceptions, orphan resolution and series edits share one transaction and ownership check.
- `events/series_split.rs`: truncating the head and creating the tail keep their union equal to the original series.
- `events/range.rs`: one query contract with its result types.
- `events/repository.rs`: all SQL for the `events` table.
- `events/projection.rs`: one reading of queued changes, so the preview and projected series agree.
- `events/provider_series.rs`: one rule set for what may be queued for a synchronized series.
- `events/validation.rs`: local, edit and imported rules side by side, so their differences stay visible.
- `providers/google_series.rs`: one series change whose split, checks and retry safety are one invariant.
- `providers/caldav/collection.rs`: one mapping between a resource and its events, read and written the same way.
- `providers/caldav/inventory.rs`: cursor, change detection and fetching together decide what may be treated as deleted.
- `providers/caldav/provider.rs`: every conditional write shares the revision and editability checks.
- `providers/icalendar/series.rs`: occurrence and series edits keep one set of recurrence identities.
- `providers/icalendar/writer.rs`: creation and selective editing must treat properties alike.
- `providers/icalendar/recurrence.rs`: converting positions between time zones is one invariant.
- `providers/icalendar/datetime.rs`: date, time and duration parsing share one value type.
- `providers/google_split.rs`: dividing a series and carrying its exceptions must agree on what an exception is.
- `sync/repository.rs`: the outbox protocol's states and persistence.
- `accounts/repository.rs`: all SQL for the `accounts` table and the status shown for it.

Other Rust files over 200 non-blank lines, such as `sync/scheduler.rs`, `accounts/google.rs` and `calendars/repository.rs`, have no recorded reason here; Rust files are not covered by the ESLint rule.

## Contributing

Read [Contributing](../CONTRIBUTING.md), [Architecture](architecture.md), and the repository's [development rules](../AGENTS.md) before making changes.

## CalDAV server test

`a_real_server_supports_the_whole_account_lifecycle` is skipped by default. It needs a disposable server over TLS with the user `user`, the password `pass`, an empty calendar named `Live` at `/user/live/`, a calendar named `Locked` in the same home that the user can only read, and the certificate of the authority that signed the server certificate. It creates and deletes events and a calendar there, and pauses the server process to simulate an outage.

```bash
DAYCTL_CALDAV_URL=https://localhost:5232/ DAYCTL_CALDAV_CA=/path/to/ca.der \
  DAYCTL_CALDAV_CA_PEM=/path/to/ca.pem DAYCTL_CALDAV_SERVER_PID=12345 \
  cargo test --manifest-path src-tauri/Cargo.toml --lib -- --ignored a_real_server
```

The test trusts that authority for its own connection only.
