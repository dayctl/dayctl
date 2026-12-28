import type { UpdateCandidate, UpdateInfo, UpdateState } from "./update.types";
import { classifyUpdateFailure, getUpdateFailureAdvice } from "./updateFailure";
import { classifyUpdate } from "./updatePolicy";

export function describeUpdate(candidate: UpdateCandidate): UpdateInfo | null {
  const { currentVersion, version, notes } = candidate;
  const kind = classifyUpdate(currentVersion, version);

  return kind ? { currentVersion, version, notes, kind } : null;
}

export function describeFailure(
  operation: "check" | "download",
  error: unknown,
  update?: UpdateInfo,
): UpdateState {
  const reason = classifyUpdateFailure(operation, error);
  const summary =
    operation === "check" ? "Unable to check for updates." : "Unable to download the update.";

  return {
    status: "error",
    operation,
    reason,
    message: `${summary} ${getUpdateFailureAdvice(reason)}`,
    ...(update && { update }),
  };
}
