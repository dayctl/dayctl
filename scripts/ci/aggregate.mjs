export const requiredJobs = ["migrations", "frontend", "native", "browser", "dependency-review"];

export function aggregateFailures(needs) {
  const names = new Set([...requiredJobs, ...Object.keys(needs)]);
  return [...names]
    .filter((name) => needs[name]?.result !== "success")
    .map((name) => `${name}: ${needs[name]?.result ?? "missing"}`);
}

export function assertAggregate(input) {
  const failures = aggregateFailures(JSON.parse(input || "{}"));
  if (failures.length) throw new Error(`Required jobs did not succeed: ${failures.join(", ")}.`);
  console.log(`All required jobs succeeded: ${requiredJobs.join(", ")}.`);
}
