import { appendFileSync } from "node:fs";
import { JOB_PLAN_KEY, describePlan, isJobRequired } from "./changePlan.mjs";
import { resolvePlan } from "./changeDetection.mjs";

export async function computePlan(root, env = process.env) {
  return resolvePlan(root, {
    eventName: env.DAYCTL_EVENT_NAME,
    baseSha: env.DAYCTL_BASE_SHA,
    headSha: env.DAYCTL_HEAD_SHA,
    forceFullReason:
      env.DAYCTL_FORCE_FULL === "true"
        ? "pushes to main always run full validation, regardless of the diff"
        : undefined,
  });
}

const OUTPUT_NAME = { "dependency-review": "dependency_review" };

export function writeGitHubOutput(plan, env = process.env) {
  if (!env.GITHUB_OUTPUT) return;
  const lines = Object.keys(JOB_PLAN_KEY).map(
    (job) => `${OUTPUT_NAME[job] ?? job}=${isJobRequired(plan, job)}`,
  );
  lines.push(`plan=${JSON.stringify(plan)}`);
  appendFileSync(env.GITHUB_OUTPUT, `${lines.join("\n")}\n`);
}

export function writeGitHubSummary(plan, env = process.env) {
  if (!env.GITHUB_STEP_SUMMARY) return;
  const rows = Object.keys(JOB_PLAN_KEY)
    .map((job) => `| ${job} | ${isJobRequired(plan, job) ? "required" : "skipped"} |`)
    .join("\n");
  const text = `## Validation plan\n\n${plan.native ? "Needs a macOS runner." : "No macOS runner needed."}\n\n| Job | |\n| --- | --- |\n${rows}\n\n\`\`\`\n${describePlan(plan)}\n\`\`\`\n`;
  appendFileSync(env.GITHUB_STEP_SUMMARY, text);
}

export async function runPlanCommand(root, env = process.env) {
  const plan = await computePlan(root, env);
  console.log(describePlan(plan));
  writeGitHubOutput(plan, env);
  writeGitHubSummary(plan, env);
  return plan;
}
