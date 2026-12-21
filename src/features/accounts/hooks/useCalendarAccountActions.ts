import { useEffect, useRef, useState } from "react";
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

  useEffect(() => {
    let disposed = false;
    let dispose: (() => void) | undefined;
    void repository
      .subscribeDisconnect((progress) => {
        const current = operationRef.current;
        if (current?.kind === "disconnect" && current.operationId === progress.operationId) {
          const next = { ...current, stage: progress.stage };
          operationRef.current = next;
          if (active.current) setOperation(next);
        }
      })
      .then((unsubscribe) => {
        if (disposed) unsubscribe();
        else dispose = unsubscribe;
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      dispose?.();
    };
  }, [repository, active]);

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
    let outcome = "ok";
    try {
      return (await task()) !== false;
    } catch (reason) {
      outcome = "failed";
      setOperationError(errorMessage(reason, fallback));
      return false;
    } finally {
      try {
        if (active.current) {
          const started = performance.now();
          await refresh();
          if (next.kind === "disconnect") {
            performance.measure("dayctl.account_disconnect.account_refresh", {
              start: started,
              end: performance.now(),
              detail: { outcome },
            });
          }
        }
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
    const operationId = crypto.randomUUID();
    return runOperation(
      { kind: "disconnect", accountId, operationId, stage: "waitingForSynchronization" },
      async () => {
        const revoked = await repository.disconnect(accountId, operationId);
        if (!revoked)
          setNotice("Provider revocation could not be confirmed on other installations.");
      },
      "Resolve pending changes or conflicts before disconnecting this account.",
    );
  }

  async function cancelDisconnect() {
    const current = operationRef.current;
    if (current?.kind !== "disconnect") return false;
    const cancelled = await repository.cancelDisconnect(current.operationId);
    if (!cancelled) {
      const next = { ...current, stage: "disconnecting" as const };
      operationRef.current = next;
      if (active.current) setOperation(next);
    }
    return cancelled;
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
    cancelDisconnect,
  };
}
