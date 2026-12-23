export const PLAN_SCHEMA = 1;

export const JOB_PLAN_KEY = Object.freeze({
  migrations: "migrations",
  frontend: "frontend",
  native: "native",
  browser: "browser",
  "dependency-review": "dependencyReview",
});

const PLAN_KEYS = [
  "documentation",
  "frontend",
  "browser",
  "native",
  "migrations",
  "dependencyReview",
  "distribution",
];

const POLICY_PREFIXES = [
  ".github/",
  "scripts/ci/",
  "scripts/release/",
  "scripts/homebrew/",
  "scripts/licenses/",
];
const POLICY_FILES = new Set([
  "test",
  "deploy",
  "package.json",
  "pnpm-lock.yaml",
  "rust-toolchain.toml",
  ".node-version",
  "vite.config.ts",
  "vitest.config.ts",
  "playwright.config.ts",
  "src-tauri/Cargo.toml",
  "src-tauri/Cargo.lock",
  "src-tauri/build.rs",
  "src-tauri/deny.toml",
  "src-tauri/tauri.conf.json",
  "src-tauri/tauri.macos.conf.json",
]);

const DOC_PREFIXES = ["docs/", "assets/screenshots/", "assets/branding/"];

const PLAIN_DOCUMENTATION_FILES = new Set(["AGENTS.md", "SECURITY.md", "CONTRIBUTING.md"]);

const FRONTEND_EMBEDDED_DOCS = new Set(["CHANGELOG.md"]);

const NATIVE_BUNDLED_DOCS = new Set(["MPL-SOURCES.md", "THIRD_PARTY_NOTICES.md"]);

const FRONTEND_BUILD_PREFIXES = ["scripts/fonts/", "scripts/themes/"];

const isUnderAny = (filePath, prefixes) => prefixes.some((prefix) => filePath.startsWith(prefix));

const POLICY = Object.freeze({ policy: true });
const UNKNOWN = Object.freeze({ unknown: true });

function classifyOne(filePath) {
  if (PLAIN_DOCUMENTATION_FILES.has(filePath)) return { documentation: true };
  if (FRONTEND_EMBEDDED_DOCS.has(filePath)) return { documentation: true, frontend: true };
  if (NATIVE_BUNDLED_DOCS.has(filePath)) return { documentation: true, native: true };

  if (POLICY_FILES.has(filePath) || isUnderAny(filePath, POLICY_PREFIXES)) return POLICY;

  if (filePath.startsWith("src-tauri/migrations/")) return { migrations: true, native: true };

  if (filePath.startsWith("src-tauri/")) return { native: true };

  if (filePath.startsWith("src/platform/tauri/"))
    return { native: true, frontend: true, browser: true };

  if (filePath.startsWith("tests/browser/") && filePath.endsWith(".pw.ts"))
    return { browser: true };

  if (
    filePath.startsWith("src/app/demo/") ||
    filePath.startsWith("scripts/demo/") ||
    isUnderAny(filePath, FRONTEND_BUILD_PREFIXES)
  )
    return { frontend: true, browser: true };

  if (filePath.startsWith("src/")) {
    if (/\.test\.tsx?$/.test(filePath)) return { frontend: true };
    return { frontend: true, browser: true };
  }

  if (filePath.endsWith(".md") || isUnderAny(filePath, DOC_PREFIXES))
    return { documentation: true };

  return UNKNOWN;
}

const EMPTY_PLAN = Object.freeze(Object.fromEntries(PLAN_KEYS.map((key) => [key, false])));
const FULL_PLAN = Object.freeze(Object.fromEntries(PLAN_KEYS.map((key) => [key, true])));

function addReason(reasons, category, filePath) {
  reasons[category] = [...(reasons[category] ?? []), filePath];
}

export function buildPlan(paths, { fullOverride } = {}) {
  const reasons = {};
  if (fullOverride) {
    addReason(reasons, "full", fullOverride);
    return { schema: PLAN_SCHEMA, ...FULL_PLAN, reasons };
  }
  if (paths.length === 0) {
    addReason(reasons, "full", "no changed paths were detected");
    return { schema: PLAN_SCHEMA, ...FULL_PLAN, reasons };
  }

  const plan = { ...EMPTY_PLAN };
  for (const filePath of paths) {
    const flags = classifyOne(filePath);
    if (flags.policy || flags.unknown) {
      Object.assign(plan, FULL_PLAN);
      addReason(reasons, flags.policy ? "policy" : "unknown", filePath);
      continue;
    }
    for (const [key, value] of Object.entries(flags)) {
      if (!value) continue;
      plan[key] = true;
      addReason(reasons, key, filePath);
    }
  }

  return { schema: PLAN_SCHEMA, ...plan, reasons };
}

export function isValidPlan(plan) {
  return (
    Boolean(plan) &&
    plan.schema === PLAN_SCHEMA &&
    PLAN_KEYS.every((key) => typeof plan[key] === "boolean")
  );
}

export function requiredGitHubJobs(plan) {
  return Object.keys(JOB_PLAN_KEY).filter((job) => isJobRequired(plan, job));
}

export function isJobRequired(plan, job) {
  if (job === "frontend") return plan.frontend || plan.documentation;
  return plan[JOB_PLAN_KEY[job]];
}

export function describePlan(plan) {
  const lines = [plan.native ? "macOS runner needed: native changed." : "No macOS runner needed."];
  for (const job of Object.keys(JOB_PLAN_KEY)) {
    const key = JOB_PLAN_KEY[job];
    const required = isJobRequired(plan, job);
    const reasonPaths = [
      ...(plan.reasons?.[key] ?? []),
      ...(job === "frontend" ? (plan.reasons?.documentation ?? []) : []),
      ...(required
        ? (plan.reasons?.policy ?? plan.reasons?.unknown ?? plan.reasons?.full ?? [])
        : []),
    ];
    const why = reasonPaths.length ? reasonPaths.slice(0, 3).join(", ") : "no relevant changes";
    lines.push(`${required ? "required" : "skipped "}  ${job.padEnd(18)} ${why}`);
  }
  return lines.join("\n");
}
