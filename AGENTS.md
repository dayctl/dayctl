# Development rules

Details: [architecture](docs/architecture.md), [frontend](docs/frontend.md), [design system](docs/design-system.md), [configuration](docs/configuration.md), [development](docs/development.md).

## Mandatory

- Run `pnpm check` and `git diff --check` before handing work over.
- Run date tests under `TZ=UTC`, `TZ=Europe/Prague` and `TZ=America/Los_Angeles` after touching date logic.
- Respect layers: `app` → `features` → `design-system` / `shared`. `design-system` and `shared` never import features.
- One source of truth. Views come from `features/calendar/utils/calendarViews.ts`, date primitives from `shared/calendarDate.ts`, formatters from `shared/formatters.ts`, configuration keys from `app/configuration/configurationSchema.ts`, layout presets from `app/layouts/layoutPresets.ts`.
- Settings belong in `Preferences` and in the configuration schema. Do not add a second store for them, and do not read or write `~/.config/dayctl` outside `src-tauri/src/config`.
- Name internal components after their parent: `CalendarToolbarHeading`, not `Heading`.
- Named exports, type-only imports, no `any`, no commented-out code, no dead code.
- One responsibility per file. A handwritten source file, test or stylesheet has at most 200 physical lines; prefer 50 to 150. `pnpm lint` enforces it. Split by responsibility, never by removing comments, compressing formatting or adding wrappers. There are no exceptions; see [development](docs/development.md#file-size).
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

- Maintain the root `CHANGELOG.md`, organized by version without release dates; record completed user-visible changes under `Unreleased`, using the existing Added, Improved and Fixed entry types with short English descriptions.
- `CHANGELOG.md` describes user-visible differences between the most recent published release and the upcoming release, not every development task, internal refactor, intermediate bug, or implementation correction. Classify changes against the last published release, not an earlier uncommitted implementation. Consolidate related entries, avoid duplicates, and don't document unfinished work as released.
- Never manually modify historical release entries or version metadata; preserve them unless correcting a factual error. Validate changelog changes using the existing release parser.
- Use `pnpm release:prepare patch|minor|major` for version changes, then `pnpm release` and `pnpm release:publish` ([release](docs/release.md)). Never introduce parallel release tooling.
- Don't prepare, commit, tag or publish a release without explicit approval.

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

## Git workflow

- One primary checkout per project. Do development on branches in it, never in a duplicate clone.
- Avoid unnecessary dependency installs and duplicated build artifacts.
- Remove temporary resources (containers, databases, scratch copies, dev servers) when a task is done.
- Commit messages are short, lowercase Conventional Commits, without AI co-author trailers.
- Use the existing repository and its existing branches by default. Create a new worktree or clone only when genuine parallel development needs it, and only with explicit authorization.
- Inspect `git status`, `git worktree list` and `git branch -vv` before changing anything. Preserve unrelated uncommitted changes; never discard, stash or overwrite them without approval.
- Do not run destructive commands (`reset --hard`, force push, branch or tag deletion) without explicit authorization.
- Do not commit, push, merge, tag or publish a release unless explicitly requested. Leave work staged or uncommitted when a task does not ask for a commit.
