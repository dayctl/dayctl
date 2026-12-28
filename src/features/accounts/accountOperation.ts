import type { AccountOperation } from "./account.types";

export function isSigningIn(operation: AccountOperation | null): boolean {
  return (
    operation?.kind === "connect" ||
    operation?.kind === "connectOutlook" ||
    operation?.kind === "reconnect"
  );
}
