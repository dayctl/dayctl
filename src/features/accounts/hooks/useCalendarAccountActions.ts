import { useRef, useState } from "react";
import type { MutableRefObject } from "react";

import type { AccountOperation, CalDavLogin, CalendarSyncReport } from "../account.types";
import type { AccountRepository } from "../accountRepository";

function errorMessage(reason: unknown, fallback: string): string {
  return reason instanceof Error ? reason.message : fallback;
}

export function useCalendarAccountActions(
  repository: AccountRepository,
  refresh: () => Promise<void>,
  active: MutableRefObject<boolean>,
) {
  const [operation, setOperation] = useState<AccountOperation | null>(null);
  const [operationError, setOperationError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [canceling, setCanceling] = useState(false);
  const operationRef = useRef<AccountOperation | null>(null);
  const cancelingRef = useRef(false);

  async function runOperation(
    next: AccountOperation,
    task: () => Promise<void | boolean>,
    fallback: string,
  ): Promise<boolean> {
    if (operationRef.current) return false;
    operationRef.current = next;
    setOperation(next);
    setOperationError(null);
    setNotice(null);
    try {
      return (await task()) !== false;
    } catch (reason) {
      setOperationError(errorMessage(reason, fallback));
      return false;
    } finally {
      try {
        if (active.current) await refresh();
      } finally {
        operationRef.current = null;
        if (active.current) setOperation(null);
      }
    }
  }

  function connect() {
    return runOperation(
      { kind: "connect" },
      async () => {
        await repository.connectGoogle();
      },
      "Unable to connect Google account.",
    );
  }

  function connectCalDav(login: CalDavLogin) {
    return runOperation(
      { kind: "connectCalDav" },
      async () => {
        await repository.connectCalDav(login);
      },
      "Unable to connect CalDAV account.",
    );
  }

  function reconnect(accountId: string) {
    return runOperation(
      { kind: "reconnect", accountId },
      async () => {
        await repository.reconnect(accountId);
      },
      "Unable to reconnect this account.",
    );
  }

  async function cancel() {
    if (operationRef.current?.kind !== "connect" && operationRef.current?.kind !== "reconnect")
      return;
    if (cancelingRef.current) return;
    cancelingRef.current = true;
    setCanceling(true);
    try {
      await repository.cancelGoogle();
      setNotice("Authorization cancellation requested.");
    } catch (reason) {
      setOperationError(errorMessage(reason, "Unable to cancel authorization."));
    } finally {
      cancelingRef.current = false;
      if (active.current) setCanceling(false);
    }
  }

  function synchronize(accountId: string) {
    return runOperation(
      { kind: "sync", accountId },
      async () => {
        const report: CalendarSyncReport = await repository.synchronize(accountId);
        if (report.outcome === "failed") {
          setOperationError("Synchronization failed. Check this account's status and try again.");
          return false;
        }
        if (report.outcome === "partiallySuccessful")
          setNotice("Some calendars could not synchronize.");
        else if (report.outcome === "deferred" || report.outcome === "coalesced")
          setNotice("Synchronization queued.");
      },
      "Unable to synchronize this calendar account.",
    );
  }

  function disconnect(accountId: string) {
    return runOperation(
      { kind: "disconnect", accountId },
      async () => {
        const revoked = await repository.disconnect(accountId);
        if (!revoked)
          setNotice("Provider revocation could not be confirmed on other installations.");
      },
      "Resolve pending changes or conflicts before disconnecting this account.",
    );
  }

  return {
    operation,
    operationError,
    notice,
    canceling,
    connect,
    connectCalDav,
    reconnect,
    cancel,
    synchronize,
    disconnect,
  };
}
