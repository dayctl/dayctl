import { isJobRequired, isValidPlan } from "./changePlan.mjs";

export const ALL_JOBS = [
  "plan",
  "migrations",
  "frontend",
  "native",
  "browser",
  "dependency-review",
];

function parsePlan(input) {
  let plan;
  try {
    plan = JSON.parse(input || "null");
  } catch (error) {
    throw new Error(`Change plan is not valid JSON: ${error.message}`, { cause: error });
  }
  if (!isValidPlan(plan)) throw new Error("Change plan is missing, invalid or inconsistent.");
  return plan;
}

// Required job + anything but success = failure. Not-required job + skipped = acceptable (it
// was conditioned off by the plan, exactly as intended). Not-required job + anything else
// unsuccessful still fails: a job the plan excused from being required can still fail for a
// real reason, and that must not be ignored.
export function aggregateFailures(needs, plan) {
  const names = new Set([...ALL_JOBS, ...Object.keys(needs)]);
  const failures = [];
  for (const name of names) {
    const result = needs[name]?.result;
    const required = name === "plan" || isJobRequired(plan, name);
    if (result === "success") continue;
    if (!required && result === "skipped") continue;
    failures.push(`${name}: ${result ?? "missing"}${required ? "" : " (unexpected)"}`);
  }
  return failures;
}

export function assertAggregate(needsInput, planInput) {
  const plan = parsePlan(planInput);
  const failures = aggregateFailures(JSON.parse(needsInput || "{}"), plan);
  if (failures.length) throw new Error(`Required jobs did not succeed: ${failures.join(", ")}.`);
  console.log("All required jobs succeeded under the validated change plan.");
}
