import { expect, it } from "vitest";

import { classifyUpdateFailure, getUpdateFailureAdvice } from "./updateFailure";

it.each([
  ["download", "The signature verification failed", "signature"],
  ["download", "The signature was created with a different key than the one provided", "signature"],
  ["download", "Invalid encoding in minisign data", "signature"],
  ["download", "The update was signed for version 0.2.6 but the update endpoint…", "signature"],
  ["download", "Invalid symbol 33, offset 4.", "signature"],
  ["download", "error sending request for url (https://example.com/)", "network"],
  ["download", "`Download request failed with status: 503 Service Unavailable`", "network"],
  ["download", "Permission denied (os error 13)", "unknown"],
  ["check", "error sending request for url (https://example.com/)", "network"],
  ["check", "Could not fetch a valid release JSON from the remote", "unknown"],
  ["install", "binary for the current target not found in the archive", "package"],
  ["install", "invalid updater binary format", "package"],
  ["install", "invalid gzip header", "package"],
  ["install", "Permission denied (os error 13)", "install"],
  ["install", { code: "UPDATE_BLOCKED", message: "Synchronization is running" }, "install"],
  ["check", undefined, "unknown"],
] as const)("%s failure %s is %s", (operation, error, reason) => {
  expect(classifyUpdateFailure(operation, error)).toBe(reason);
});

it("never blames the connection for a failed signature check", () => {
  expect(getUpdateFailureAdvice("signature")).not.toMatch(/connection/i);
});
