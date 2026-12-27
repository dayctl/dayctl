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
```

`./deploy doctor` checks your toolchain against the pins above, including Xcode, the SDK, both macOS targets, Git and disk space, and tells you what's missing.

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

Set `XDG_CONFIG_HOME` to a scratch directory as well, so a development run does not read or write the configuration file of your installed application:

```sh
XDG_CONFIG_HOME=/tmp/dayctl-dev pnpm tauri dev --config '{"identifier":"app.dayctl.calendar.test"}'
```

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

`./deploy release local` builds, signs and verifies both architectures for a tagged release. See [release](release.md#publishing-a-release).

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

Runs, in order, the same four groups as CI: `pnpm check:migrations` (the [migration history check](database.md#published-migration-history)); `pnpm check:frontend` (ESLint, Prettier, TypeScript, then application, infrastructure and distribution Vitest projects, the latter two single-worker on Node); `pnpm check:rust` (the frontend bundle, then license policy checks and resource generation in that order for the same reason as [native development](#native-development), then Rust formatting, Clippy and tests); and `pnpm check:webkit` (the [browser smoke suite](#browser-tests)). Each group is also its own script, so `pnpm check:rust` on its own runs exactly what CI's `native` job runs.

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

| Command                 | Runs                                                           | When                                                  |
| ----------------------- | -------------------------------------------------------------- | ----------------------------------------------------- |
| `pnpm check:webkit`     | Scenarios tagged `@smoke`, one worker, no flaky passes allowed | `pnpm check`, every pull request and `main`           |
| `pnpm test:browser`     | Every functional scenario in `tests/browser`                   | Before merging interaction, layout or styling changes |
| `pnpm test:performance` | [Benchmarks](#benchmarks) in `tests/performance`               | On demand                                             |

The complete suite also runs on Linux when the CI workflow is started by hand: `gh workflow run ci.yml --ref <branch>`. A manual run never counts as release validation.

All three use Playwright's WebKit and a bundled build. Playwright builds the application with `NODE_ENV=development` and serves it with `vite preview` on port 4173, or on `PLAYWRIGHT_PORT`. The bundle loads a few files instead of several hundred modules, and it keeps the in-memory repositories that a production build never contains. The tests do not use or disturb a running `pnpm dev`. They use fixed dates and preferences, never access the native SQLite database or a Google account, and don't cover native WKWebView behavior, trackpad momentum, or iOS gestures — see [Native testing](#native-testing) for those.

Tests that need a native backend stub `window.__TAURI_INTERNALS__.invoke` per page (`tests/browser/overlapFixture.ts`), so test data is isolated per browser context. See [Linux-first validation](#linux-first-validation) for the one test that stays macOS-only.

Tag a scenario `@smoke` only if it covers a journey no other smoke scenario covers: startup, navigation, creating, editing, deleting, persistence, recurring events, drag and resize, keyboard use, configuration or essential settings. Keep variants such as themes, sizes and modifier keys in the complete suite, one test per distinct behavior, and test pure logic in Vitest. A flaky smoke test is a defect to fix, not a reason to remove its tag.

Browser tests assert visible state, not timing: wait for the expected state with `expect.poll` or a locator assertion instead of a fixed delay, or advance the installed clock with `page.clock.runFor`. WebKit moves CSS transitions between frames, so a position read during one can change before the next input event; compare against the state recorded in the input event itself. Do not assert frame times or global React commit counts. Render-count guarantees belong in unit tests of the hook that owns the state, such as `useCalendarManipulation.test.ts`.

### Native testing

Some behavior only the macOS application can verify:

- Keyboard modes, focus, shortcuts, and command completion — after changing editor key handling, check `g`, `ga`, `gg`, invalid continuations, the pending-key timeout and Escape; that the pending-key indicator clears on completion, cancellation, focus change, mode change, save and editor close; Escape with nested pickers and Select menus in the popover and the compact sheet; Vim disabled, IME composition and repeated keys; and dirty `:q` and `:q!`.
- Trackpad gestures and event manipulation.
- Nested dialogs, menus, and editor interactions.
- Window state, application lifecycle, and native integrations.
- Notifications, their actions and permission, and the menu bar calendar. These need a bundled application: build one with its own identifier and `XDG_CONFIG_HOME`, so it has separate data, settings and permission.
- Synchronization, offline changes, and conflict recovery.

None of this is automated: it needs a real user session, Keychain access and native gestures that neither CI nor a scripted local run can provide safely.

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

Sidebar, calendar, Settings and event interactions, in WebKit with sparse and dense fixtures:

```sh
TZ=UTC pnpm test:performance
```

This reports frame intervals, handler duration, DOM writes, observer callbacks, React commits and DOM size as `SIDEBAR_PROFILE`, `INTERACTION_PROFILE` and `CALENDAR_PROFILE` lines. Set `PROFILE_COMPONENTS=1` to add the components that rendered most in each scenario; this walks the fiber tree on every commit and slows the run, so use it for attribution only, not as a default. None of this fails on timing, and neither `pnpm check` nor CI runs it. Results come from Playwright's WebKit and a development-mode bundle, not the native macOS web view.

## Repository tooling

`./deploy` is a small release-ops CLI, not a validation engine. Day-to-day checking is `pnpm check` against your working tree (see [Running checks](#running-checks)) — the same commands CI runs.

| Command                                            | Description                                                                                     |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `./deploy doctor`                                  | Check pinned runtimes, license tools, Xcode, SDK, both macOS targets, Git and disk space.       |
| `./deploy status`                                  | Show the branch, commit, remote CI result and release tag status for HEAD.                      |
| `./deploy release patch\|minor\|major`             | Prepare version files after a dry run and confirmation. Does not commit, tag, push or publish.  |
| `./deploy release tag`                             | Create and push a new version tag after migration and exact-SHA CI checks, then confirmation.   |
| `./deploy release local`                           | Build, sign, upload and verify a draft on this Mac. Run again to resume.                        |
| `./deploy release publish`                         | Verify the draft again and publish it after confirmation.                                       |
| `./deploy homebrew <tag> <tap-checkout> [--apply]` | Validate a published release and show the cask diff. See [release](release.md#manual-recovery). |
| `./deploy help`                                    | Show usage.                                                                                     |

### Daily workflow

Run `pnpm check` (or a single group, e.g. `pnpm check:frontend`) while editing, commit, push, and open a pull request. GitHub's required status checks are the enforcement boundary (see [Continuous integration](#continuous-integration)) — there is no local pre-push gate to install or bypass, and nothing blocks `git push` itself.

### Continuous integration

`ci.yml` runs each check group as its own job, installing from the lockfiles on a fresh runner. Every job runs on every push and pull request unconditionally — there is no path-based skip logic and no aggregating job; each job below is its own required GitHub status check. A prior iteration classified changed paths to skip jobs selectively and funneled every result through one aggregate `checks` job; it added roughly 1,500 lines of custom orchestration and testing to avoid work that was, in practice, rarely skippable, and it never once demonstrably reduced macOS usage on a real push. It was removed; see [git history](https://github.com/dayctl/dayctl/pull/186) if resurrecting path-based skipping is ever justified by measured need.

| Job                 | Runner           | Steps                                                                      |
| ------------------- | ---------------- | -------------------------------------------------------------------------- |
| `dependency-review` | `ubuntu-26.04`   | Pull request dependency review only; the job always reports a status.      |
| `frontend`          | `ubuntu-26.04`   | Migration history, lint, formatting, types and Vitest                      |
| `native`            | `macos-15-intel` | Production build, Cargo fetch, licenses, Rust formatting, Clippy and tests |
| `browser`           | `ubuntu-24.04`   | WebKit smoke suite; the complete suite when started by hand                |

Each job calls the matching `pnpm check:*` script, so a CI failure reproduces locally with the identical command. A new push cancels the previous run of the same pull request. Runs on `main` are never cancelled by a later push, because a release needs the result for its exact commit. `gh run rerun --failed` repeats only the failed jobs; GitHub lists the other jobs again in the new attempt with their original times and results. See [Release](release.md) for publishing and distribution.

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

## Troubleshooting

CI stages are named in the output — inspect the failing stage before rerunning.

- **Toolchain error:** run `./deploy doctor` and compare your versions with the [prerequisites](#prerequisites).
- **License failure:** confirm the frontend build passed before `pnpm licenses:generate`, and check `scripts/licenses/`. Keep generated reports ignored.
- **Rust failure:** check `rust-toolchain.toml` and `Cargo.lock`, then run `cargo fetch --locked --manifest-path src-tauri/Cargo.toml`.
- **Native build failure:** check for missing Rust targets or the wrong Xcode selection.
- **Playwright failure on GitHub Actions:** traces and screenshots are kept for seven days and contain only fixture data.

`ubuntu-26.04`, `ubuntu-24.04`, `macos-15-intel` and `xcode-27` are standard GitHub-hosted runner images; `.github/actionlint.yaml` lists some of them under `self-hosted-runner` only because actionlint's bundled catalog doesn't yet recognize these image names, not because they're custom or self-hosted infrastructure. `macos-15-intel` does not check the Xcode version (`scripts/ci/environment.mjs` only verifies it for release-equivalent validation), so CI isn't coupled to a specific Xcode release. Both architecture release builds in `release.yml` stay on `xcode-27` (Apple Silicon), since release packaging requires that exact Xcode major version; `native` runs on the separate Intel pool described below.

### Linux-first validation

Only `native` requires macOS, and it holds only the Rust stages that need the macOS SDK and frameworks. Everything portable runs on Linux, so a macOS runner-allocation failure blocks one job instead of all native validation.

`native` cannot move to Linux: `providers::google` (OAuth token storage) depends on the macOS Keychain through `security-framework`, so the module — and the roughly 120 tests under `sync/google_*` that exercise it — is gated `#[cfg(target_os = "macos")]` and will not compile on Linux without a cross-platform credential store, which is out of scope here. This was verified directly (a Linux container build with the Tauri/WebKitGTK system packages installed compiles cleanly until it reaches this module).

The browser suite runs on `ubuntu-24.04`, pinned to the same Playwright version as `package.json`. That version publishes a matching `mcr.microsoft.com/playwright:v<version>-noble` container, which is how Linux parity was verified before the move; the job itself uses `actions/setup-node` plus `playwright install-deps webkit` rather than the container, so it keeps the repository's pinned Node.

One browser test stays macOS-only: `context-menu.pw.ts` asserts that Control-click is a secondary click, which WebKit implements only on macOS. It skips itself elsewhere with that reason, so CI no longer covers it — it runs in a local macOS `pnpm test:browser` and belongs on the [native testing](#native-testing) checklist. The sibling tests use the right mouse button and cover the menu on both platforms.

### Runner allocation failures

A job can fail with `conclusion: cancelled`, `runner_id: 0`, no runner name, and zero steps. This means GitHub never assigned the job a runner at all — the job never started, so it's not a code, test, or toolchain failure, and rerunning the exact same commit without code changes is the correct first response, not a workflow change. `native` ran on the arm64 `macos-15` pool and hit this repeatedly; it now runs on the separate `macos-15-intel` pool instead, a distinct runner pool from the one that was failing to allocate. If allocation failures recur on the Intel pool too, this is a GitHub-side capacity issue, not something this repository's workflow configuration can observe or control, and the macOS-only Google provider (see [Linux-first validation](#linux-first-validation)) means there is no Linux fallback for this job short of a credential-storage refactor.

## File size exceptions

ESLint warns above 200 non-blank lines in TypeScript, excluding tests and `tokens.css`. Review files over 150 lines; do not split cohesive code only to meet a number. These production files are large for a reason:

- `useCalendarManipulation.ts`: one preview lifecycle around shared refs and the auto-scroll loop.
- `useCalendarGestures.ts`: one gesture state machine that owns the pager, edge paging and pointer listeners.
- `useCalendarCommands.ts`: the one place the command registry is assembled.
- `useCalendarScreenState.ts`: one hook assembling the screen's layout, panel and overlay state.
- `CalendarScreen.tsx`: composes the controllers and delegates everything else.
- `SearchDialog.tsx`: search and the command palette share one keyboard and list state machine.
- `commandCatalog.ts`: one catalog of command names, labels and arguments.
- `commandReports.ts`: the texts of every command that answers with a report.
- `calendarEventCommands.ts`: event commands share one selection and its permission checks.
- `dateExpression.ts`: one grammar for typed dates.
- `CalendarPicker.tsx`: trigger, search and list share one keyboard and selection state.
- `ResizeHandle.tsx`: pointer, keyboard and clamping logic for one draggable control.
- `SettingsKeymap.tsx`: one keymap editor covering the list, conflicts and reset together.
- `eventForm.ts`: one form model with its conversions and validation.
- `calendarSelection.ts`: one range model and its pure helpers.
- `SettingsPanel.tsx`: navigation, search and page focus share one view state.
- `SettingsSearchView.tsx`: result list, keymap switch and advanced reveal share one selection.
- `settingsSearchCatalog.ts`: one catalog whose order is the order of the settings pages.
- `useConfigurationFile.ts`: reading, pending changes and write retries share one state machine.
- `preferences.ts`: one schema with its defaults and its parser, so a new preference cannot be added to only one of them.
- `reminders/engine.rs`: one transaction decides what is due, shown, handed over and withdrawn.
- `reminders/native.rs`: the whole macOS notification bridge, with its stand-in for other platforms.
- `reminders/service.rs`: one owner of the scheduler thread and its state.
- `reminders/store.rs`: reading, inheriting and writing reminders share one set of owner rules.
- `menu_bar.rs`: one owner of the status item and its popover.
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
