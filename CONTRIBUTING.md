# Contributing

## Setup

Follow the [development guide](docs/development.md) to install the pinned toolchain, check your environment and start the application with a separate development identifier.

Google sign-in needs your own OAuth client ([Google Calendar configuration](docs/google-calendar.md)). Local calendars work without it.

## Workflow

1. Pick or discuss an issue, so the direction is agreed before you invest time in it.
2. Create a short-lived branch off `main`.
3. Make one focused change. Read the [development rules](AGENTS.md) and the [architecture](docs/architecture.md) first.
4. Add or update tests for the behavior you changed.
5. Commit your work.
6. Run `pnpm check` and `git diff --check`.
7. Open a pull request into `main`.

### Branch naming

```text
feat/calendar-provider
fix/calendar-navigation
perf/calendar-rendering
refactor/event-editor
docs/development
```

### Commits

[Conventional Commits](https://www.conventionalcommits.org/), without scopes:

```text
feat: add calendar provider
fix: stabilize event navigation
perf: optimize event rendering
refactor: simplify update manager
test: cover recurring event editing
docs: improve development guide
```

A few meaningful commits are better than one per line changed; you don't need to split every small edit into its own commit.

### Before opening a pull request

- Run `pnpm check` and `git diff --check`.
- Add a `CHANGELOG.md` entry under `Unreleased` for user-visible changes.
- There is no local pre-push gate; CI on the pull request needs to pass before merging. It covers migrations and the frontend, not Rust or the browser suites; see [native checks](docs/development.md#native-checks) for when those are required.

`main` is protected: changes land through reviewed pull requests, not direct pushes. Releases are prepared by the maintainer ([release](docs/release.md)).
