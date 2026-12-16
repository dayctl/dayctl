# Development rules

Details: [architecture](docs/architecture.md), [frontend](docs/frontend.md), [design system](docs/design-system.md), [development](docs/development.md).

## Mandatory

- Run `pnpm check` and `git diff --check` before handing work over.
- Run date tests under `TZ=UTC`, `TZ=Europe/Prague` and `TZ=America/Los_Angeles` after touching date logic.
- Respect layers: `app` → `features` → `design-system` / `shared`. `design-system` and `shared` never import features.
- One source of truth. Views come from `features/calendar/utils/calendarViews.ts`, date primitives from `shared/calendarDate.ts`, formatters from `shared/formatters.ts`.
- Name internal components after their parent: `CalendarToolbarHeading`, not `Heading`.
- Named exports, type-only imports, no `any`, no commented-out code, no dead code.
- One responsibility per file. Review files over 150 lines; over 200 needs a reason listed in [development](docs/development.md#file-size-exceptions). Do not split cohesive code only to meet a number.
- Date-only values (`YYYY-MM-DD`), local wall-clock time and absolute timestamps are different things. Never convert between them implicitly. All-day end dates are exclusive.
- Events are read and written only through `EventRepository`. SQL lives only in `src-tauri`; expose no generic query command and never fall back to temporary storage in a production build.
- Schema changes are new migrations. Never edit a released migration or discard user data.
- Do not log event titles, descriptions or locations.
- No new framework, remote resource, analytics or unsafe HTML. Do not weaken the Tauri CSP or capabilities.
- Do not change a test to accept an accidental behavior change.
- Keep the docs accurate in the same change.

## Writing

- Use plain, readable technical English. Describe current behavior and contracts, not how the work was done.
- Keep task IDs, phase names, agent reports and prompt references out of source and public documents.
- Use descriptive names. Comment only constraints, invariants, security decisions and behavior the code cannot express.
- Keep one document per topic, close to what it describes; link instead of repeating. Remove obsolete comments and documents.
- Do not claim production readiness, compliance or availability without evidence. Keep unfinished features inaccessible.

## Dependencies and commits

- Add a dependency only when it is justified, with a locked version.
- Use lowercase Conventional Commits without scopes.

## Changelog and releases

- Maintain the root `CHANGELOG.md`, organized by version without release dates; record completed user-visible changes under `Unreleased`.
- Use supported entry types and short English descriptions. Consolidate related entries and avoid duplicates.
- Don't document unfinished work as released. Preserve historical entries unless correcting a factual error.
- Use `pnpm release:prepare patch|minor|major` for version changes.
- Don't create release versions, commits, tags, or publications without explicit approval.
- `CHANGELOG.md` describes user-visible differences between the most recent published release and the upcoming release. It does not record every development task, internal refactor, intermediate bug, or implementation correction. Classify changes against the last published release, not against an earlier uncommitted implementation.

## Implementation conventions

- Search for existing components, hooks, types and utilities before creating new ones.
- Use typed configuration for repeated options and behaviors.
- Derive values from existing state instead of maintaining duplicate state.
- Keep shared components independent of feature-specific behavior.
- Use design-system tokens and variants instead of duplicated styling.
- Keep feature-specific code inside its owning feature.
- Move code into shared only when it has a clear shared responsibility.
- Keep native APIs behind platform adapters.
- Prefer composition over inheritance and unnecessary abstraction.
- Add regression tests for behavior changes and bug fixes.
- Preserve keyboard accessibility, touch behavior and both color themes.
- Do not refactor unrelated modules without a concrete reason.
- Remove obsolete implementations after replacing them.

## Code comments

- Prefer self-explanatory code over comments.
- Use descriptive names, explicit types, and small, focused functions.
- Do not add routine JSDoc, Rustdoc, or inline comments.
- Keep necessary explanations of non-obvious invariants, security constraints, and compatibility requirements.
- Never add comments describing implementation history, task numbers, or planned phases.
- Keep architectural explanations in `docs/`.

## Changelog and releases

- Record completed user-facing changes under `## Unreleased` in `CHANGELOG.md`.
- Follow the existing Added, Improved, and Fixed entry format.
- Validate changelog changes using the existing release parser.
- Never manually modify historical release entries or version metadata.
- Use `./deploy` and the existing release scripts for release preparation, validation, builds, and tagging.
- Never introduce parallel release tooling.
- Do not prepare or publish a release without explicit approval.
