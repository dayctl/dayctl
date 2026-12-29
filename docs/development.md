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
```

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
pnpm tauri dev
```

`pnpm licenses:generate` reads license and attribution data from the production frontend bundle, so the build has to exist first — the same order `pnpm check` uses. Skipping it leaves `src-tauri/resources/licenses/` (gitignored, not present on a fresh clone) empty or stale, which only affects the bundled license texts shown in the app's About screen, not whether dayctl starts.

### Development data

A development build never uses the data of the installed application. It replaces the production identifier with its own, keeps its configuration in a separate directory, and refuses to start when its data directory or database leads to the production one, also through a link:

| Environment | Identifier                | Configuration           |
| ----------- | ------------------------- | ----------------------- |
| Production  | `app.dayctl.calendar`     | `~/.config/dayctl/`     |
| Development | `app.dayctl.calendar.dev` | `~/.config/dayctl-dev/` |

The identifier covers the SQLite database, Keychain entries and window state. Pass `--config '{"identifier":"app.dayctl.calendar.test"}'` for a further separate set.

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

The `Release` workflow builds, signs and verifies both architectures for a tagged release. See [release](release.md#steps).

## Demo workspace

`pnpm dev` (frontend-only, in-memory repositories) can seed a deterministic, realistic two-month calendar dataset — six local calendars, recurring and one-off events, a multi-day trip, a holiday, a couple of intentionally dense days, plus tasks with lists, tags, subtasks and time blocks — for UI development and screenshots, without a native build and without touching any real calendar data.

```sh
pnpm dev
# then open:
# http://localhost:1420/?demo=1                      (reference date: today)
# http://localhost:1420/?demo=1&demoDate=2026-02-02   (fixed reference date)
```

This only activates in a development build running outside Tauri, and only with the explicit `demo=1` query parameter — it never runs in a production build or the native app, and it never touches the real database, a real account, or Keychain. Reloading re-seeds from scratch; there's nothing to reset separately.

## Browser demo

The website embeds the application itself. `pnpm build:demo` builds it from `demo.html` and `src/demo.tsx` with `vite.demo.config.ts` into `node_modules/.cache/dayctl-browser-demo`. The website copies that folder with its own `pnpm sync:demo`. The desktop build does not use any of these files.

- `src/app/demo/DemoApp.tsx` renders the same `ApplicationProviders` and `WorkspaceRoot` as the desktop application, with the in-memory repositories and the demo workspace data. A new workspace or feature appears in the demo without extra work; add sample data for it to `seedDemoData`.
- `@tauri-apps/*` resolves to `src/platform/browser/nativeUnavailable.ts`, which refuses every native call. A feature that needs the installed app must check `isTauri()` or show the refusal.
- The page has a content security policy without any connections, and its storage is replaced by memory, so a reload restores the initial state.
- The demo runs in an iframe. `guardHostPage` hands wheel scrolling to the page until someone clicks the demo or presses a key in it, and `Shift+Esc` returns the focus to the page. `demoMessages.ts` lists the messages both sides exchange.

`pnpm test:demo` builds the demo and tests the production bundle inside a host page. Run it after changing one of these files or the application shell.

## Product screenshots and demo video

`scripts/demo` captures the images of the README and the website from the native app on macOS. It builds `dayctlDemo` under the identifier `app.dayctl.calendar.webdemo`, so it has its own database, and seeds fictional events and the tasks of the demo workspace. Set `DAYCTL_DEMO` to another name ending in `demo` for a separate build and database. It never reads the real database or an account.

It needs Screen Recording and Accessibility permission for the terminal, plus `node`, `cwebp`, `img2webp` and Xcode's Swift compiler. It sends keys to the demo app only, and works while another app is in front. The demo app comes to the front for a moment each time it starts, so do not type while it does. Review every image and the whole video before publishing.

```sh
work=$(mktemp -d)
scripts/demo/native.sh build "$work"
env -u TOOLCHAINS xcrun --toolchain XcodeDefault swiftc scripts/demo/native/*.swift -o "$work/demo"
scripts/demo/record.sh "$work"
scripts/demo/screenshots.sh "$work"
scripts/demo/native.sh stop "$work"
DAYCTL_CAPTURE_DIR="$work/shots" pnpm exec playwright test capture-sharing --project=webkit
scripts/demo/export.sh "$work"
```

Sharing and invitations need a Google account, so those two images come from the browser build with test fixtures. `screenshots.sh` takes the names of the parts to repeat, such as `calendar` or `tasks`. Images go to `assets/screenshots/`, from where the website copies them; the video and poster go to `demo-output/`, which Git ignores. The video's key overlay lists the keys the recorder sent, timed against the captured frames.

## Running checks

```sh
pnpm check
```

Runs, in order, four groups: `pnpm check:migrations` (the [migration history check](database.md#published-migration-history)); `pnpm check:frontend` (ESLint, Prettier, TypeScript and the application tests at the same time, then the infrastructure and distribution Vitest projects, single-worker); `pnpm check:rust` (the frontend bundle, then license policy checks and resource generation in that order for the same reason as [native development](#native-development), then Rust formatting, Clippy and tests); and `pnpm check:webkit` (the [browser smoke suite](#browser-tests)). Each group is also its own script, so one can run alone. CI runs only the first two; see [when to run the native checks](#native-checks).

Individual checks, if you want just one:

```sh
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

Vitest runs `src/**/*.test.ts` on Node and `src/**/*.test.tsx` in jsdom, because creating a DOM costs more than most of these tests. A `.test.ts` file that needs a DOM starts with `// @vitest-environment jsdom`.

Calendar screen integration tests (`src/features/calendar/*.test.tsx`) and Homebrew distribution tests (`scripts/homebrew/**/*.test.*`) run with a 15-second timeout; everything else keeps the 5-second default. After changing date logic, also run the date tests under `TZ=Europe/Prague` and `TZ=America/Los_Angeles`.

### Browser tests

| Command                 | Runs                                                           | When                                                  |
| ----------------------- | -------------------------------------------------------------- | ----------------------------------------------------- |
| `pnpm check:webkit`     | Scenarios tagged `@smoke`, one worker, no flaky passes allowed | `pnpm check`                                          |
| `pnpm test:browser`     | Every functional scenario in `tests/browser`                   | Before merging interaction, layout or styling changes |
| `pnpm test:performance` | [Benchmarks](#benchmarks) in `tests/performance`               | On demand                                             |
| `pnpm test:demo`        | The [browser demo](#browser-demo) in `tests/demo`              | Before updating the website demo                      |

The first three use Playwright's WebKit and a bundled build. Playwright builds the application with `NODE_ENV=development` and serves it with `vite preview` on port 4173, or on `PLAYWRIGHT_PORT`. The bundle loads a few files instead of several hundred modules, and it keeps the in-memory repositories that a production build never contains. The tests do not use or disturb a running `pnpm dev`. They use fixed dates and preferences, never access the native SQLite database or a Google account, and don't cover native WKWebView behavior, trackpad momentum, or iOS gestures — see [Native testing](#native-testing) for those.

Tests that need a native backend stub `window.__TAURI_INTERNALS__.invoke` per page (`tests/browser/overlapFixture.ts`), so test data is isolated per browser context.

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

This reports frame intervals, handler duration, DOM writes, observer callbacks, React commits and DOM size as `SIDEBAR_PROFILE`, `INTERACTION_PROFILE` and `CALENDAR_PROFILE` lines, and `TASKS_PROFILE` for two task libraries: a daily one with 60 open tasks, 200 completed ones and 25 time blocks, and a large one with 5,000, 20,000 and 8,000. For each action it reports the mean time in the key handler, until React has committed and until the next frame, with the number of commits, rendered components and rows, and repository requests. Set `PROFILE_COMPONENTS=1` to add the components that rendered most in each scenario; this walks the fiber tree on every commit and slows the run, so use it for attribution only, not as a default. None of this fails on timing, and neither `pnpm check` nor CI runs it. Results come from Playwright's WebKit and a development-mode bundle, not the native macOS web view.

## Continuous integration

`ci.yml` has one job, `ci`, on Linux: frozen install, `pnpm check:migrations` and `pnpm check:frontend`. That covers the published migration history, types, lint, formatting, the file size limit, unit and integration tests, and the release and Homebrew scripts. It runs for every pull request and every push to `main`, and it is the one required status check. A new push to a pull request cancels the previous run. Dependabot groups minor and patch updates into one pull request per ecosystem and never merges them.

It uses no dependency cache: the frozen install takes about four seconds.

### Native checks

CI does not compile Rust, run a browser or package the app, so a green pull request says nothing about them. Run these on a Mac:

| Change                                                              | Before merging                                                  |
| ------------------------------------------------------------------- | --------------------------------------------------------------- |
| `src-tauri`, Rust toolchain or a Cargo update, also from Dependabot | `pnpm check:rust`                                               |
| Interaction, focus, layout, or a UI dependency update               | `pnpm check:webkit`, and `pnpm test:browser` for larger changes |
| Performance-sensitive rendering                                     | `pnpm test:performance`                                         |

`pnpm release:tag` runs `check:rust` and `check:webkit` on the exact release commit and does not tag it when one fails. The complete browser suite, the benchmarks and [native testing](#native-testing) stay manual.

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

- **License failure:** confirm the frontend build passed before `pnpm licenses:generate`, and check the versions of cargo-deny and cargo-about. Copies in `~/.cargo/bin` are used before others, such as newer ones from Homebrew.
- **Rust failure:** check `rust-toolchain.toml` and `Cargo.lock`, then run `cargo fetch --locked --manifest-path src-tauri/Cargo.toml`.
- **Native build failure:** check for missing Rust targets or the wrong Xcode selection.

## File size

A handwritten source file has at most 200 physical lines, counting blank lines and comments. Aim for 50 to 150. `pnpm lint` fails on a longer TypeScript, JavaScript, CSS or Rust file, tests included; the limit lives in `scripts/ci/fileSize.mjs`. There are no exceptions.

Split a file by responsibility. Do not shorten it by removing comments, joining statements or adding modules that only forward to another one.

Generated files, lockfiles, SQL migrations and JSON fixtures are not checked. Large static tables are split by subject and joined in one place, as `app/commands/commandCatalog.ts` does with `app/commands/catalog/`.

## Contributing

Read [Contributing](../CONTRIBUTING.md), [Architecture](architecture.md), and the repository's [development rules](../AGENTS.md) before making changes.
