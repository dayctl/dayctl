# Contributing

## Setup

Install the pinned toolchain described in [development](docs/development.md), then:

```sh
corepack enable
pnpm install --frozen-lockfile
./deploy doctor
./deploy hooks install
pnpm tauri dev
```

Google sign-in needs your own build configuration ([Google configuration](docs/google-calendar.md)). Local calendars work without it.

## Changes

- Read the [development rules](AGENTS.md) and the [architecture](docs/architecture.md).
- Work on a short-lived branch and open a pull request into `main`.
- Run `pnpm check` and `git diff --check` before asking for review.
- Add a `CHANGELOG.md` entry under `Unreleased` for user-visible changes.
- Use Conventional Commits without scopes, for example `fix: keep draft after failed save`.

Releases are prepared by the maintainer ([release](docs/release.md)).
