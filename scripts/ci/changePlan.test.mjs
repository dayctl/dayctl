import { describe, expect, it } from "vitest";
import {
  JOB_PLAN_KEY,
  buildPlan,
  describePlan,
  isJobRequired,
  isValidPlan,
  requiredGitHubJobs,
} from "./changePlan.mjs";

const ALL_FALSE = {
  documentation: false,
  frontend: false,
  browser: false,
  native: false,
  migrations: false,
  dependencyReview: false,
  distribution: false,
};
const ALL_TRUE = Object.fromEntries(Object.keys(ALL_FALSE).map((key) => [key, true]));

describe("buildPlan: documentation and branding", () => {
  it("README-only change needs only documentation", () => {
    expect(buildPlan(["README.md"])).toMatchObject({ ...ALL_FALSE, documentation: true });
  });

  it("screenshot-only change needs only documentation", () => {
    expect(buildPlan(["assets/screenshots/week-light.png"])).toMatchObject({
      ...ALL_FALSE,
      documentation: true,
    });
  });

  it("docs plus React changes need documentation and frontend/browser, not native", () => {
    const plan = buildPlan(["docs/development.md", "src/features/calendar/CalendarScreen.tsx"]);
    expect(plan).toMatchObject({
      documentation: true,
      frontend: true,
      browser: true,
      native: false,
    });
  });

  it.each([["AGENTS.md"], ["SECURITY.md"], ["CONTRIBUTING.md"]])(
    "%s is prose nothing reads: documentation only, never native or macOS",
    (file) => {
      expect(buildPlan([file])).toMatchObject({ ...ALL_FALSE, documentation: true });
    },
  );

  it("CHANGELOG.md is embedded into the app by changelogPlugin.mjs: documentation and frontend, not native", () => {
    expect(buildPlan(["CHANGELOG.md"])).toMatchObject({
      ...ALL_FALSE,
      documentation: true,
      frontend: true,
    });
  });

  it.each([["MPL-SOURCES.md"], ["THIRD_PARTY_NOTICES.md"]])(
    "%s is bundled into the native app's licenses resource: documentation and native",
    (file) => {
      expect(buildPlan([file])).toMatchObject({ ...ALL_FALSE, documentation: true, native: true });
    },
  );

  it.each([["scripts/fonts/generate.mjs"], ["scripts/themes/themesPlugin.mjs"]])(
    "%s is a Vite build plugin: frontend and browser, not native",
    (file) => {
      expect(buildPlan([file])).toMatchObject({ ...ALL_FALSE, frontend: true, browser: true });
    },
  );
});

describe("buildPlan: frontend", () => {
  it("demo workspace changes need frontend and browser", () => {
    expect(buildPlan(["src/app/demo/demoDataset.ts"])).toMatchObject({
      ...ALL_FALSE,
      frontend: true,
      browser: true,
    });
  });

  it("CSS-only change needs frontend and browser", () => {
    expect(buildPlan(["src/design-system/global.css"])).toMatchObject({
      ...ALL_FALSE,
      frontend: true,
      browser: true,
    });
  });

  it("settings changes need frontend and browser", () => {
    expect(buildPlan(["src/features/settings/components/SettingsAppearance.tsx"])).toMatchObject({
      ...ALL_FALSE,
      frontend: true,
      browser: true,
    });
  });

  it("design system changes need frontend and browser", () => {
    expect(buildPlan(["src/design-system/components/ResizeHandle.tsx"])).toMatchObject({
      ...ALL_FALSE,
      frontend: true,
      browser: true,
    });
  });

  it("a frontend unit test file needs frontend but not browser", () => {
    expect(buildPlan(["src/features/calendar/CalendarKeyboard.test.tsx"])).toMatchObject({
      ...ALL_FALSE,
      frontend: true,
    });
  });

  it("a browser spec needs only browser", () => {
    expect(buildPlan(["tests/browser/calendar-overlap.pw.ts"])).toMatchObject({
      ...ALL_FALSE,
      browser: true,
    });
  });

  it("application-used asset changes (app icon) need frontend and browser, not documentation", () => {
    expect(buildPlan(["src/assets/app-icon.svg"])).toMatchObject({
      ...ALL_FALSE,
      frontend: true,
      browser: true,
    });
  });
});

describe("buildPlan: native and the IPC bridge", () => {
  it("a Rust change needs only native", () => {
    expect(buildPlan(["src-tauri/src/events/repository.rs"])).toMatchObject({
      ...ALL_FALSE,
      native: true,
    });
  });

  it("a deleted Rust file still needs native", () => {
    expect(buildPlan(["src-tauri/src/events/old_module.rs"])).toMatchObject({
      ...ALL_FALSE,
      native: true,
    });
  });

  it("a Tauri capability file needs native", () => {
    expect(buildPlan(["src-tauri/capabilities/default.json"])).toMatchObject({
      ...ALL_FALSE,
      native: true,
    });
  });

  it("the TypeScript native bridge needs native, frontend and browser", () => {
    expect(buildPlan(["src/platform/tauri/tauriEventRepository.ts"])).toMatchObject({
      ...ALL_FALSE,
      native: true,
      frontend: true,
      browser: true,
    });
  });

  it("a renamed frontend file classifies by both its old and new path", () => {
    const plan = buildPlan(["src/features/calendar/Old.tsx", "src/platform/tauri/New.ts"]);
    expect(plan).toMatchObject({ frontend: true, browser: true, native: true });
    expect(plan.reasons.frontend).toContain("src/features/calendar/Old.tsx");
    expect(plan.reasons.native).toContain("src/platform/tauri/New.ts");
  });

  it("a renamed native file classifies by both paths even if the destination looks unrelated", () => {
    const plan = buildPlan(["src-tauri/src/old.rs", "docs/renamed-by-mistake.md"]);
    expect(plan.native).toBe(true);
    expect(plan.documentation).toBe(true);
  });
});

describe("buildPlan: migrations", () => {
  it("a SQLite migration needs migrations and native", () => {
    expect(buildPlan(["src-tauri/migrations/0010_add_index.sql"])).toMatchObject({
      ...ALL_FALSE,
      migrations: true,
      native: true,
    });
  });
});

describe("buildPlan: dependencies and toolchain force full validation", () => {
  it.each([
    ["package.json"],
    ["pnpm-lock.yaml"],
    ["src-tauri/Cargo.toml"],
    ["src-tauri/Cargo.lock"],
  ])("%s forces full validation", (file) => {
    expect(buildPlan([file])).toEqual(expect.objectContaining(ALL_TRUE));
  });
});

describe("buildPlan: infrastructure and security policy", () => {
  it.each([
    [".github/workflows/ci.yml"],
    ["scripts/ci/changePlan.mjs"],
    ["scripts/ci/aggregate.mjs"],
    ["scripts/release/publishDraft.mjs"],
    ["scripts/homebrew/update.mjs"],
    ["scripts/licenses/generate-all.mjs"],
    ["test"],
    ["deploy"],
    ["vitest.config.ts"],
    ["playwright.config.ts"],
  ])("%s forces full validation and cannot be classified as documentation-only", (file) => {
    const plan = buildPlan([file]);
    expect(plan).toEqual(expect.objectContaining(ALL_TRUE));
    expect(plan.documentation).toBe(true);
  });

  it("a CI workflow change cannot be hidden alongside an unrelated doc change", () => {
    const plan = buildPlan(["README.md", ".github/workflows/ci.yml"]);
    expect(plan).toEqual(expect.objectContaining(ALL_TRUE));
  });

  it("the classifier changing itself forces full validation (cannot self-exempt)", () => {
    expect(buildPlan(["scripts/ci/changePlan.mjs"]).native).toBe(true);
  });
});

describe("buildPlan: unknown paths", () => {
  it("an unrecognized path forces full validation rather than silently passing", () => {
    const plan = buildPlan(["some/new/top-level/thing.xyz"]);
    expect(plan).toEqual(expect.objectContaining(ALL_TRUE));
    expect(plan.reasons.unknown).toContain("some/new/top-level/thing.xyz");
  });

  it("one unknown path among many known ones still forces full validation", () => {
    const plan = buildPlan(["README.md", "whatever.bin"]);
    expect(plan).toEqual(expect.objectContaining(ALL_TRUE));
  });
});

describe("buildPlan: edges", () => {
  it("an empty diff forces full validation rather than skipping everything", () => {
    const plan = buildPlan([]);
    expect(plan).toEqual(expect.objectContaining(ALL_TRUE));
    expect(plan.reasons.full).toBeDefined();
  });

  it("a fullOverride reason forces full validation without inspecting paths", () => {
    const plan = buildPlan(["README.md"], { fullOverride: "workflow_dispatch" });
    expect(plan).toEqual(expect.objectContaining(ALL_TRUE));
    expect(plan.reasons.full).toContain("workflow_dispatch");
  });

  it("mixed changes union every triggered flag", () => {
    const plan = buildPlan([
      "README.md",
      "src/features/calendar/CalendarScreen.tsx",
      "src-tauri/src/lib.rs",
    ]);
    expect(plan).toMatchObject({
      documentation: true,
      frontend: true,
      browser: true,
      native: true,
      migrations: false,
    });
  });
});

describe("plan validity and job gating", () => {
  it("rejects a malformed plan", () => {
    expect(isValidPlan(null)).toBe(false);
    expect(isValidPlan({})).toBe(false);
    expect(isValidPlan({ schema: 1, frontend: "yes" })).toBe(false);
    expect(isValidPlan({ schema: 2, ...ALL_FALSE })).toBe(false);
  });

  it("accepts a well-formed plan", () => {
    expect(isValidPlan(buildPlan(["README.md"]))).toBe(true);
  });

  it("maps every GitHub job to a plan key", () => {
    expect(Object.keys(JOB_PLAN_KEY)).toEqual([
      "migrations",
      "frontend",
      "native",
      "browser",
      "dependency-review",
    ]);
  });

  it("the frontend job is required by either frontend or documentation changes", () => {
    const docsOnly = buildPlan(["README.md"]);
    expect(isJobRequired(docsOnly, "frontend")).toBe(true);
    expect(isJobRequired(docsOnly, "native")).toBe(false);

    const codeOnly = buildPlan(["src-tauri/src/lib.rs"]);
    expect(isJobRequired(codeOnly, "frontend")).toBe(false);
  });

  it("requiredGitHubJobs lists exactly the required job names", () => {
    expect(requiredGitHubJobs(buildPlan(["src-tauri/src/lib.rs"]))).toEqual(["native"]);
    expect(requiredGitHubJobs(buildPlan(["README.md"])).sort()).toEqual(["frontend"]);
  });

  it("describePlan never throws and mentions whether macOS is needed", () => {
    expect(describePlan(buildPlan(["README.md"]))).toContain("No macOS runner needed");
    expect(describePlan(buildPlan(["src-tauri/src/lib.rs"]))).toContain("macOS runner needed");
  });
});

// The exact changed-path list of PR #185 (origin/main...origin/docs/release-0.2.7), captured so
// a future classifier change that regresses this real pull request fails here, not in CI.
const PR_185_PATHS = [
  "AGENTS.md",
  "CONTRIBUTING.md",
  "README.md",
  "SECURITY.md",
  "assets/branding/app-banner.png",
  "assets/screenshots/command-line.png",
  "assets/screenshots/command-palette.png",
  "assets/screenshots/keyboard-settings.png",
  "assets/screenshots/month-view.png",
  "assets/screenshots/search.png",
  "assets/screenshots/themes.png",
  "assets/screenshots/week-dark.png",
  "assets/screenshots/week-light.png",
  "docs/architecture.md",
  "docs/development.md",
  "docs/keyboard-shortcuts.md",
  "docs/release.md",
  "scripts/demo/capture-screenshots.mjs",
  "src/app/App.tsx",
  "src/app/demo/demoDataTemplates.ts",
  "src/app/demo/demoDataset.ts",
  "src/app/demo/seedDemoData.ts",
];

describe("buildPlan: regression, PR #185's real diff", () => {
  it("needs documentation, frontend and browser, but no macOS runner", () => {
    const plan = buildPlan(PR_185_PATHS);
    expect(plan).toMatchObject({
      documentation: true,
      frontend: true,
      browser: true,
      native: false,
      migrations: false,
      dependencyReview: false,
    });
    expect(isJobRequired(plan, "native")).toBe(false);
    expect(requiredGitHubJobs(plan).sort()).toEqual(["browser", "frontend"]);
  });

  it("each documentation path is attributed, not swallowed by a blanket policy match", () => {
    const plan = buildPlan(PR_185_PATHS);
    for (const file of ["AGENTS.md", "SECURITY.md", "CONTRIBUTING.md", "README.md"])
      expect(plan.reasons.documentation).toContain(file);
    expect(plan.reasons.policy).toBeUndefined();
  });

  it("the demo workspace is why browser is required, not an incidental side effect", () => {
    const plan = buildPlan(PR_185_PATHS);
    expect(plan.reasons.browser).toEqual(
      expect.arrayContaining([
        "src/app/demo/demoDataset.ts",
        "scripts/demo/capture-screenshots.mjs",
      ]),
    );
  });
});

describe("buildPlan: the four required scenarios, side by side", () => {
  it("documentation-only", () => {
    expect(buildPlan(["README.md", "docs/architecture.md"])).toMatchObject({
      ...ALL_FALSE,
      documentation: true,
    });
  });

  it("frontend-only", () => {
    expect(buildPlan(["src/design-system/global.css"])).toMatchObject({
      ...ALL_FALSE,
      frontend: true,
      browser: true,
    });
  });

  it("native-only", () => {
    expect(buildPlan(["src-tauri/src/events/repository.rs"])).toMatchObject({
      ...ALL_FALSE,
      native: true,
    });
  });

  it("mixed (documentation + frontend + native together)", () => {
    const plan = buildPlan(["README.md", "src/app/App.tsx", "src-tauri/src/lib.rs"]);
    expect(plan).toMatchObject({
      documentation: true,
      frontend: true,
      browser: true,
      native: true,
    });
  });

  it("unknown forces everything, including macOS", () => {
    const plan = buildPlan(["some/new/thing.xyz"]);
    expect(plan).toEqual(expect.objectContaining(ALL_TRUE));
  });
});
