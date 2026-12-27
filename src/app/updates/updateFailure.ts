import type { UpdateFailureReason, UpdateOperation } from "./update.types";

const SIGNATURE =
  /signature|minisign|signed for version|invalid symbol|invalid (?:last symbol|input length|padding)/i;
const PACKAGE =
  /not found in the archive|invalid updater binary format|archive|gzip|deflate|unexpected end of file/i;
const NETWORK =
  /error sending request|error decoding response body|request failed with status|timed out|dns error|connection/i;

const ADVICE: Record<UpdateFailureReason, string> = {
  signature: "The download did not pass its signature check, so it was not installed.",
  package: "The downloaded package is damaged.",
  network: "Check your connection and try again.",
  install: "The installed application was not replaced.",
  unknown: "Try again later.",
};

function getText(error: unknown): string {
  if (typeof error === "string") return error;

  return error && typeof error === "object" && "message" in error ? String(error.message) : "";
}

export function classifyUpdateFailure(
  operation: UpdateOperation,
  error: unknown,
): UpdateFailureReason {
  const text = getText(error);

  if (SIGNATURE.test(text)) return "signature";
  if (operation !== "check" && PACKAGE.test(text)) return "package";
  if (operation === "install") return "install";

  return NETWORK.test(text) ? "network" : "unknown";
}

export function getUpdateFailureAdvice(reason: UpdateFailureReason): string {
  return ADVICE[reason];
}
