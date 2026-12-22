export function describeJobOutcome(job) {
  const stepCount = job.steps?.length ?? 0;
  const neverAllocated = job.conclusion === "cancelled" && !job.runner_id && stepCount === 0;

  if (neverAllocated) {
    return (
      `${job.name}: cancelled before GitHub assigned a runner (no runner id, no steps). ` +
      "This is a runner allocation failure, not a code or test failure. " +
      "See docs/development.md#runner-allocation-failures."
    );
  }

  return `${job.name}: ${job.conclusion ?? job.status}`;
}

export async function diagnoseRun({ owner, repo, runId, token, fetchImpl = fetch }) {
  if (!owner || !repo || !runId || !token) {
    return ["Runner diagnostics skipped: missing repository, run id or token."];
  }

  const response = await fetchImpl(
    `https://api.github.com/repos/${owner}/${repo}/actions/runs/${runId}/jobs?filter=latest&per_page=100`,
    { headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" } },
  );

  if (!response.ok) {
    return [`Runner diagnostics unavailable: ${response.status} ${response.statusText}`];
  }

  const { jobs } = await response.json();
  const unsuccessful = jobs.filter((job) => job.conclusion && job.conclusion !== "success");

  return unsuccessful.length ? unsuccessful.map(describeJobOutcome) : [];
}
