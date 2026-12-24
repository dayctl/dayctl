# Development

## Introduction

dayctl is a Tauri 2 application: a React and TypeScript frontend, a Rust backend, and SQLite storage. This guide covers the practical workflows — getting a working environment, running the frontend with and without the native shell, trying the demo dataset, and running the project's checks. For how the pieces fit together, see [Architecture](architecture.md); for release preparation, see [Release](release.md).

## Prerequisites

| Tool        | Version |
| ----------- | ------- |
| Node.js     | 24.24.0 |
| pnpm        | 12.25.1 |
| Rust        | 1.97.1  |
| Xcode       | 27      |
| cargo-deny  | 0.20.2  |
| cargo-about | 0.9.3   |

The repository pins Node.js, pnpm, and Rust in `.node-version`, `package.json`, and `rust-toolchain.toml`. Install Node.js through your version manager and Rust through rustup. Native builds also need Xcode 27 (`sudo xcode-select --switch /Applications/Xcode.app`); iOS and Android targets are opt-in and not required for calendar or frontend work.

```sh
cargo install cargo-deny --version 0.20.2 --locked
cargo install cargo-about --version 0.9.3 --features cli --locked
```

Release validation builds both macOS architectures:

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
```

## Quick start

```sh
git clone https://github.com/dayctl/dayctl.git
cd dayctl

corepack enable
pnpm install --frozen-lockfile

./deploy doctor
./deploy hooks install
```

`./deploy doctor` checks your toolchain against the pins above, including Xcode, the SDK, both macOS targets, Git and disk space, and tells you what's missing. `./deploy hooks install` installs the repository's pre-push hook (see [Repository tooling](#repository-tooling)).

From here, pick a workflow: [frontend development](#frontend-development) needs nothing further; [native development](#native-development) needs the license resources generated once.

## Frontend development

```sh
pnpm dev
```

This runs the Vite dev server only — no Tauri, no Rust build, no native window. When the app detects it isn't running inside Tauri, it uses in-memory event and calendar repositories instead of the native SQLite-backed ones, so there's nothing to install or reset between runs. This is the right workflow for UI, calendar interaction, and styling work that doesn't touch native code, IPC, or persistence.

See [Demo workspace](#demo-workspace) for a realistic dataset to develop and screenshot against in this mode.

## Native development

```sh
pnpm build
pnpm licenses:generate
pnpm tauri dev --config '{"identifier":"app.dayctl.calendar.test"}'
```

`pnpm licenses:generate` reads license and attribution data from the production frontend bundle, so the build has to exist first — the same order `pnpm check` and CI use. Skipping it leaves `src-tauri/resources/licenses/` (gitignored, not present on a fresh clone) empty or stale, which only affects the bundled license texts shown in the app's About screen, not whether dayctl starts.

### Development data

Use a separate application identifier so native data — the SQLite database, Keychain entries, window state — stays apart from your installed, production copy:

| Environment | Identifier                 |
| ----------- | -------------------------- |
| Production  | `app.dayctl.calendar`      |
| Development | `app.dayctl.calendar.test` |

For synchronization testing, use a dedicated Google test account and test calendars. A different application identifier isolates _local_ data, not the remote calendar — two different identifiers syncing the same Google or CalDAV account still operate on the same remote data and can still conflict with each other. See [Google Calendar configuration](google-calendar.md) for OAuth setup.

### Packaging one architecture

`pnpm tauri dev` and `pnpm tauri build` target the host architecture by default. To package one specific architecture:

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

`./deploy build` does this for both architectures and keeps the results in `artifacts/<commit-sha>/aarch64/` and `x64/`. For recovering a failed release build, see [release](release.md#failed-releases).

## Demo workspace

`pnpm dev` (frontend-only, in-memory repositories) can seed a deterministic, realistic two-month calendar dataset — six local calendars, recurring and one-off events, a multi-day trip, a holiday, a couple of intentionally dense days — for UI development and screenshots, without a native build and without touching any real calendar data.

```sh
pnpm dev
# then open:
# http://localhost:1420/?demo=1                      (reference date: today)
# http://localhost:1420/?demo=1&demoDate=2026-02-02   (fixed reference date)
```

This only activates in a development build running outside Tauri, and only with the explicit `demo=1` query parameter — it never runs in a production build or the native app, and it never touches the real database, a real account, or Keychain. Reloading re-seeds from scratch; there's nothing to reset separately.

To regenerate the product screenshots from this dataset:

```sh
pnpm dev &
node scripts/demo/capture-screenshots.mjs
```

The script drives real WebKit (via Playwright) at a fixed viewport, reference date, and preference set, and writes the files under `assets/screenshots/`. This renders the actual frontend in a real browser engine — it is not a mockup — but it is still the browser-rendered frontend, not the native WKWebView shell. It does not replace manually verifying trackpad gestures, native menus, window chrome, or anything else that only the native app can show (see [Native testing](#native-testing)).

## Running checks

```sh
pnpm check
```

Runs with `CI=true` and `TZ=UTC` and covers, in order: the [migration history check](database.md#published-migration-history); ESLint, Prettier and TypeScript; application tests (jsdom), infrastructure tests and distribution tests (all Vitest, the latter two single-worker on Node); the frontend build, then license policy checks and resource generation (in that order, for the same reason as [native development](#native-development)); Rust formatting, Clippy and tests; and Playwright WebKit tests.

A run for a pushed commit can be limited to one group with `pnpm check <group>`: `migrations`, `frontend`, `rust` or `webkit`. A group run never writes a validation record (see [Repository tooling](#repository-tooling)). Browser tests start their own server on a free port, so a running `pnpm dev` doesn't block them.

Individual checks, if you want just one:

```sh
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

Calendar screen integration tests (`src/features/calendar/*.test.tsx`) and Homebrew distribution tests (`scripts/homebrew/**/*.test.*`) run with a 15-second timeout; everything else keeps the 5-second default. After changing date logic, also run the date tests under `TZ=Europe/Prague` and `TZ=America/Los_Angeles`.

### Browser tests

```sh
pnpm exec playwright install webkit
pnpm test:browser
```

These use WebKit, Vite's dev server, fixed dates and preferences, and in-memory repositories. They never access the native SQLite database or a Google account, and they don't cover native WKWebView behavior, trackpad momentum, or iOS gestures — see [Native testing](#native-testing) for those.

Each test stubs its own `window.__TAURI_INTERNALS__.invoke` per page (`tests/browser/overlapFixture.ts`), so test data is isolated per browser context, not shared through the dev server. Validation runs the suite with one worker and fails on a test that passes only after a retry. In CI the suite runs on Linux; see [Linux-first validation](#linux-first-validation) for the one test that stays macOS-only.

### Native testing

Some behavior only the macOS application can verify:

- Keyboard modes, focus, shortcuts, and command completion — after changing editor key handling, check `g`, `ga`, `gg`, invalid continuations, the pending-key timeout and Escape; that the pending-key indicator clears on completion, cancellation, focus change, mode change, save and editor close; Escape with nested pickers and Select menus in the popover and the compact sheet; Vim disabled, IME composition and repeated keys; and dirty `:q` and `:q!`.
- Trackpad gestures and event manipulation.
- Nested dialogs, menus, and editor interactions.
- Window state, application lifecycle, and native integrations.
- Synchronization, offline changes, and conflict recovery.

None of this is automated; see [isolation](#isolation).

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

This reports frame intervals, handler duration, DOM writes, observer callbacks, React commits and DOM size as `SIDEBAR_PROFILE` lines. Set `PROFILE_COMPONENTS=1` to add the components that rendered most in each scenario; this walks the fiber tree on every commit and slows the run, so use it for attribution only, not as a default. None of this fails on timing. Results come from the browser and the development server, not the native macOS web view, unless you run it against a production build.

## Repository tooling

`./deploy check` and `./deploy build` validate the **committed HEAD**, not your working tree: both snapshot HEAD into a detached, temporary worktree first, so uncommitted changes are excluded from validation and reported as a problem rather than silently included. The temporary checkout, home directory, and test output are removed afterward.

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

## Test runner

| Command                      | Behavior                                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------- |
| `./test`                     | Interactive menu. Off a terminal it prints usage and exits 1.                            |
| `./test plan [--base R]`     | Shows which checks the current changes require and why, without running anything.        |
| `./test affected [--base R]` | Runs only what `plan` requires, in the working tree. Never authorizes a push.            |
| `./test quick`               | Migrations and frontend checks in the working tree. Never authorizes a push.             |
| `./test ci`                  | Full checks for committed HEAD in an isolated checkout. Same engine as `./deploy check`. |
| `./test stress`              | Repeated, contended and shuffled tests.                                                  |
| `./test release`             | Checks plus both architecture packages. Same engine as `./deploy build`.                 |
| `./test report`              | The latest run. `--json` prints it as JSON.                                              |
| `./test retry`               | Reruns the failed stages of the latest run in the working tree. Never records success.   |
| `./test doctor`              | Same as `./deploy doctor`.                                                               |

`--base` defaults to the merge base with `origin/main` (or the previous commit if that remote ref
is unavailable locally). `plan`/`affected` use the exact same classifier as the `plan` job in CI
(see [path-aware validation](#path-aware-validation)); they diff your current working tree, so
they reflect uncommitted changes too, which `./test ci`'s isolated checkout deliberately does not.

Exit codes are 0 for passed, 1 for failed or flaky, 2 for blocked by the toolchain and 130 for cancelled. After a run in a terminal, `r` retries failed stages, `l` opens the log and `o` opens the HTML report. `NO_COLOR` removes color; without a terminal the output is plain lines.

### Daily workflow

Use `./test affected` while editing — it runs only what your actual changes require. Commit, run `./test ci` (always full, regardless of what changed), then push. `./deploy hooks install` enables the pre-push check. `./test plan` alone is useful any time you just want to know what a change would trigger, including on CI.

### Pre-push requirements

Each pushed ref's tip commit needs a validation record. Release tags need one from `./test release`. A record is accepted only when all of these match: commit, tree, record schema, pipeline files, every required stage, tool versions, operating system, architecture and checksum.

`./test ci` reuses a matching record instead of running again; `--force` reruns. Starting a run removes the earlier record, so a failed, flaky or interrupted run leaves the commit blocked. Only `./test ci` and `./test release` write records.

Beyond the CI stages, `./test ci` runs `actionlint` when it is installed and repeats `calendar-overlap` three times without retries.

### Stress testing

```sh
./test stress
./test stress --repeat 10
./test stress --filter calendar-overlap --filter settings-search
./test stress --seed 4211
./test stress --budget 30
./test stress --tree
```

Three rounds, all without retries: the browser tests with one worker, the browser tests with two workers, then the unit tests in shuffled order. The default repeat is 5. The seed is printed and recorded; Playwright has no seeded order. A test that both passes and fails is `flaky`. `--tree` tests the working tree instead of committed HEAD.

The whole run is bounded by `--budget` minutes, 15 by default. Each round gets whatever remains; a round that exceeds it is terminated and the result is `TIMEOUT`, with diagnostics kept. The one-worker round is the baseline — if it does not pass cleanly the contended round is skipped, because a suite that is already unstable serially tells you nothing new under contention.

Stress results are only as good as the machine. `./deploy doctor` reports load, free memory and competing Playwright or Vitest processes, and warns when the machine is oversubscribed. On a saturated machine Vitest can fail to fork workers at all and tests can exceed their timeout by more than an order of magnitude; read those failures as capacity problems, not application bugs, and rerun on an idle machine before investigating code.

### Reproducing a failure

The report lists each failed browser test with its error and a command:

```sh
pnpm exec playwright test tests/browser/<file>:<line> --project=webkit --retries=0 --repeat-each=10
```

### Artifacts and retention

Each run writes `~/.cache/dayctl/test-runs/<run-id>/` (`DAYCTL_REPORTS_DIR` overrides the root): `manifest.json`, `environment.json`, `summary.json`, `report.html`, `logs/run.log` and Playwright results, screenshots and traces. Traces hold console and network activity of fixture data. Common credential shapes are redacted from logs and errors. The newest 20 runs are kept. A forcibly killed run can leave a `dayctl-preflight-*` directory in the system temporary directory and a worktree entry; `git worktree prune` removes the entry.

### Isolation

An isolated run uses a detached worktree, a temporary home directory and an allow-listed environment, so credentials in your shell are not inherited. A worktree isolates source, not access: tests still run as your user and can reach your Keychain and network. Automated native runtime validation is blocked until application data, Keychain items, the updater and the network can be isolated and verified.

### Local versus remote validation

A local record is a developer safeguard, not a security boundary: `git push --no-verify` skips it and the files can be edited. A local pass does not predict a remote one: dependency review runs only on GitHub, the Linux jobs run on macOS locally, and hosted runner allocation is outside local control.

<<<<<<< HEAD
GitHub's required `checks` status is the real enforcement boundary: the repository ruleset requires it before a pull request can merge into `main`. The local pre-push gate still stays strict — it is a convenience that catches a broken commit before it reaches a pull request at all, not a substitute for the remote gate.
=======

GitHub's required `checks` status is the actual enforcement boundary: the repository ruleset on `main` requires it to pass before a pull request can merge. The local pre-push gate stays strict regardless — it catches a broken commit before it reaches a pull request at all, and remains useful even though it isn't the final word.

> > > > > > > f1e68ba (docs: simplify project documentation)

`./deploy check` and `./deploy build` snapshot HEAD into a detached worktree, so uncommitted changes are excluded and reported. The temporary checkout, home directory and test output are removed afterwards. `cargo-deny` and `cargo-about` are installed in the run's Cargo home instead of changing your global tools.

Both are installed from their upstream GitHub release archives for the pinned version and host target, rejected unless the download matches the `.sha256` published beside it, and then required to report the pinned version. Building them from source is the fallback when no archive matches the platform or the download fails, which keeps an unsupported host working at the old cost. Prebuilt installation of both takes seconds; from source it took around five minutes of every cold macOS CI job.

### Preflight cache

`./deploy check` keeps the pnpm store and metadata, the Corepack download, Cargo home, compiled dependencies and the browser download in `~/.cache/dayctl/preflight/<toolchain>/` (`DAYCTL_CACHE_DIR` overrides the root).

- The directory name covers the OS, architecture, Node, Rust, Xcode, SDK, license tool versions and build flags. A change starts an empty cache and deletes the old one. Lockfiles and features are tracked by pnpm and Cargo.
- The `dayctl` crate is rebuilt from the validated commit on every run.
- A license tool is reused only if it has the recorded checksum and reports the pinned version.
- While another run holds the cache, a run uses an empty temporary one.
- `./deploy build`, and therefore `./deploy` and release tags, never read the cache.
- Caches never carry test results; only a validation record does.

The cache is trusted as far as your user account is: a check of a commit you don't trust can write to it. Delete the directory to start over.

### Continuous integration

<<<<<<< HEAD
`ci.yml` runs the groups as separate jobs, each conditioned on a `plan` job's output. Each job
installs from the lockfiles on a fresh runner.
=======

`ci.yml` runs each check group as a separate job, each installing from the lockfiles on a fresh runner:

> > > > > > > f1e68ba (docs: simplify project documentation)

| Job                 | Runner         | Stages                                                                     |
| ------------------- | -------------- | -------------------------------------------------------------------------- |
| `plan`              | `ubuntu-26.04` | Classifies the changed paths; always runs, never skipped                   |
| `migrations`        | `ubuntu-26.04` | Migration history                                                          |
| `frontend`          | `ubuntu-26.04` | Lint, formatting, types and Vitest                                         |
| `browser`           | `ubuntu-24.04` | Full WebKit browser suite                                                  |
| `native`            | `macos-15`     | Production build, Cargo fetch, licenses, Rust formatting, Clippy and tests |
| `dependency-review` | `ubuntu-26.04` | Pull request dependency review; included in the aggregate gate             |
| `checks`            | `ubuntu-26.04` | Fails unless every job the plan required succeeded.                        |

Build artifacts stay in the ignored `artifacts/<commit-sha>/`. Validation records for clean commits stay in `~/.cache/dayctl/validation/`. Git hooks can be bypassed, so required remote CI on `main` remains the real enforcement boundary, not the local hook. See [Release](release.md) for publishing and distribution.

## Optional integrations

Google Calendar sign-in needs your own OAuth client — see [Google Calendar configuration](google-calendar.md). Local calendars and CalDAV work without any additional setup.

### CalDAV server test

`a_real_server_supports_the_whole_account_lifecycle` is skipped by default. It needs a disposable server over TLS with the user `user`, the password `pass`, an empty calendar named `Live` at `/user/live/`, a calendar named `Locked` in the same home that the user can only read, and the certificate of the authority that signed the server certificate. It creates and deletes events and a calendar there, and pauses the server process to simulate an outage.

```bash
DAYCTL_CALDAV_URL=https://localhost:5232/ DAYCTL_CALDAV_CA=/path/to/ca.der \
  DAYCTL_CALDAV_CA_PEM=/path/to/ca.pem DAYCTL_CALDAV_SERVER_PID=12345 \
  cargo test --manifest-path src-tauri/Cargo.toml --lib -- --ignored a_real_server
```

The test trusts that authority for its own connection only.

### Path-aware validation

`plan` runs first, on every pull request and push, and never skips itself: it diffs the actual
base and head commits (the merge candidate for a pull request, the pushed range for a push),
classifies every changed path with `scripts/ci/changePlan.mjs`, and writes which of
`migrations`, `frontend`, `native`, `browser` and `dependency-review` are required as job
outputs and a step summary. The other jobs each carry `if: needs.plan.outputs.<job> == 'true'`;
a job the plan did not require shows as **skipped**, not failed, and that is the expected,
successful outcome for an irrelevant job.

The classifier is conservative by construction:

- A documentation-only change (`*.md`, `docs/`, `assets/screenshots/`, `assets/branding/`)
  needs only `frontend` (which also runs the documentation and link checks) — no macOS runner.
- Frontend source, CSS, the demo workspace and Playwright specs need `frontend` and/or
  `browser`, never `native`.
- Anything under `src-tauri/` needs `native`; a migration under `src-tauri/migrations/` needs
  `native` and `migrations` together. `src/platform/tauri/` — the TypeScript side of the native
  bridge — conservatively needs all three, since a contract change there can break native
  behavior without touching `src-tauri/` at all.
- Changes to the validation, security or release trust model itself — `.github/`,
  `scripts/ci/`, `scripts/release/`, `scripts/homebrew/`, `scripts/licenses/`, `AGENTS.md`,
  `SECURITY.md`, the pinned toolchain and lockfiles, `test`, `deploy` — force every job
  required. The classifier cannot exempt a change to itself, or to the policies it enforces.
- A path the classifier does not recognize, an empty diff, or a detection failure (a missing
  merge base, a non-fast-forward push, a `workflow_dispatch` run) all force full validation
  rather than silently narrowing it. A rename counts both its old and new path, so moving a
  Rust file into a path that looks unrelated still requires `native`.

`node scripts/ci/cli.mjs plan` is what the `plan` job runs; `./test plan` and `./test affected`
(below) are the local equivalents and share the exact same classifier and detection code — there
is one place path classification happens, not one per caller.

Path-awareness applies to pull requests. A push to `main` — always a merge of an already-reviewed
pull request — always runs full validation regardless of the diff; `main`'s own history is what
the release gate trusts, so it gets the complete, unconditional check every time, not a narrowed
one. A successful docs-only or frontend-only pull request check never authorizes anything beyond
that pull request merging; it does not substitute for `main`'s own full run, and it does not
authorize a release by itself.

The `checks` job aggregates against the plan, not a fixed list: a required job that is anything
but successful fails the run, and so does a job the plan excused that fails or is cancelled
instead of being cleanly skipped — being optional does not mean a real failure in it is ignored.
A missing or malformed plan fails `checks` outright.

## Troubleshooting

CI stages are named in the output — inspect the failing stage before rerunning.

- **Toolchain error:** run `./deploy doctor` and compare your versions with the [prerequisites](#prerequisites).
- **License failure:** confirm the frontend build passed before `pnpm licenses:generate`, and check `scripts/licenses/`. Keep generated reports ignored.
- **Rust failure:** check `rust-toolchain.toml` and `Cargo.lock`, then run `cargo fetch --locked --manifest-path src-tauri/Cargo.toml`.
- **Native build failure:** check for missing Rust targets or the wrong Xcode selection.
- **Playwright failure on GitHub Actions:** traces and screenshots are kept for seven days and contain only fixture data.

`ubuntu-26.04`, `ubuntu-24.04`, `macos-15` and `xcode-27` are standard GitHub-hosted runner images; `.github/actionlint.yaml` lists some of them under `self-hosted-runner` only because actionlint's bundled catalog doesn't yet recognize these image names, not because they're custom or self-hosted infrastructure. `macos-15` does not check the Xcode version (`scripts/ci/environment.mjs` only verifies it for release-equivalent validation), so CI isn't coupled to a specific Xcode release. Both architecture release builds in `release.yml` stay on `xcode-27`, since release packaging requires that exact Xcode major version.

### Linux-first validation

Only `native` requires macOS, and it holds only the Rust stages that need the macOS SDK and frameworks. Everything portable runs on Linux, so a macOS runner-allocation failure blocks one job instead of all native validation.

The browser suite runs on `ubuntu-24.04`, pinned to the same Playwright version as `package.json`. That version publishes a matching `mcr.microsoft.com/playwright:v<version>-noble` container, which is how Linux parity was verified before the move; the job itself uses `actions/setup-node` plus `playwright install-deps webkit` rather than the container, so it keeps the repository's pinned Node.

One browser test stays macOS-only: `context-menu.pw.ts` asserts that Control-click is a secondary click, which WebKit implements only on macOS. It skips itself elsewhere with that reason, so CI no longer covers it — it runs in a local macOS `./test ci` and belongs on the [native testing](#native-testing) checklist. The sibling tests use the right mouse button and cover the menu on both platforms.

### Runner allocation failures

A job can fail with `conclusion: cancelled`, `runner_id: 0`, no runner name, and zero steps. This means GitHub never assigned the job a runner at all — the job never started, so it's not a code, test, or toolchain failure, and rerunning the exact same commit without code changes is the correct first response, not a workflow change. The cause behind a specific occurrence (shared image demand, a transient platform issue, something else) isn't something this repository's workflow configuration can observe or control.

The `checks` job's "Diagnose unsuccessful jobs" step (`node scripts/ci/cli.mjs diagnose-run`) calls the Jobs API for the current run and names this failure mode explicitly in the step summary, instead of leaving a bare `cancelled` to be read as an ordinary failure.

## File size exceptions

ESLint warns above 200 non-blank lines in TypeScript, excluding tests and `tokens.css`. Review files over 150 lines; do not split cohesive code only to meet a number. These production files are large for a reason:

- `useCalendarManipulation.ts`: one preview lifecycle around shared refs and the auto-scroll loop.
- `useCalendarCommands.ts`: the one place the command registry is assembled.
- `useCalendarScreenState.ts`: one hook assembling the screen's layout, panel and overlay state.
- `CalendarScreen.tsx`: composes the controllers and delegates everything else.
- `SearchDialog.tsx`: search and the command palette share one keyboard and list state machine.
- `ResizeHandle.tsx`: pointer, keyboard and clamping logic for one draggable control.
- `SettingsKeymap.tsx`: one keymap editor covering the list, conflicts and reset together.
- `settingsSearchCatalog.ts`: one static catalog mapping every setting to its search entry; splitting it would separate entries from the options they describe.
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
