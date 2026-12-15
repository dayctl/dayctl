# Contributing

## Setup

Follow the [development guide](docs/development.md) to install the pinned toolchain, check your environment and start the application with a separate development identifier.

Google sign-in needs your own OAuth client ([Google Calendar configuration](docs/google-calendar.md)). Local calendars work without it.

## Changes

- Read the [development rules](AGENTS.md) and the [architecture](docs/architecture.md).
- Work on a short-lived branch and open a pull request into `main`.
- Run `pnpm check` and `git diff --check` before asking for review.
- Add a `CHANGELOG.md` entry under `Unreleased` for user-visible changes.
- Use Conventional Commits without scopes, for example `fix: keep draft after failed save`.

Releases are prepared by the maintainer ([release](docs/release.md)).
