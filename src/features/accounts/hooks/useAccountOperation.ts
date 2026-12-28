import { useCallback, useEffect, useRef, useState } from "react";
import type { MutableRefObject } from "react";

import type { AccountOperation } from "../account.types";
import type { AccountRepository } from "../accountRepository";

export function errorMessage(reason: unknown, fallback: string): string {
  return reason instanceof Error ? reason.message : fallback;
}

export function useAccountOperation(
  repository: AccountRepository,
  refresh: () => Promise<void>,
  active: MutableRefObject<boolean>,
) {
  const [operation, setOperation] = useState<AccountOperation | null>(null);
  const [operationError, setOperationError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const operationRef = useRef<AccountOperation | null>(null);

  const advance = useCallback(
    (next: AccountOperation) => {
      operationRef.current = next;
      if (active.current) setOperation(next);
    },
    [active],
  );

  useEffect(() => {
    let disposed = false;
    let dispose: (() => void) | undefined;
    void repository
      .subscribeDisconnect((progress) => {
        const current = operationRef.current;
        if (current?.kind === "disconnect" && current.operationId === progress.operationId) {
          advance({ ...current, stage: progress.stage });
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
  }, [repository, advance]);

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

  return {
    operation,
    operationError,
    notice,
    operationRef,
    runOperation,
    advance,
    setOperationError,
    setNotice,
  };
}
