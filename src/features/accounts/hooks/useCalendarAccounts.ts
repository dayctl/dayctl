import { useCallback, useEffect, useRef, useState } from "react";

import type { CalendarAccount, CalendarProviderInfo, GoogleSetupStatus } from "../account.types";
import type { AccountRepository } from "../accountRepository";
import { loadAccountSnapshot } from "./loadAccountSnapshot";
import { useCalendarAccountActions } from "./useCalendarAccountActions";
import { errorMessage } from "./useAccountOperation";

export function useCalendarAccounts(repository: AccountRepository) {
  const [accounts, setAccounts] = useState<CalendarAccount[]>([]);
  const [providers, setProviders] = useState<CalendarProviderInfo[]>([]);
  const [setup, setSetup] = useState<GoogleSetupStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [subscriptionError, setSubscriptionError] = useState<string | null>(null);

  const active = useRef(false);
  const requestId = useRef(0);
  const refreshPromise = useRef<Promise<void> | null>(null);
  const refreshPending = useRef(false);

  const refresh = useCallback(async () => {
    refreshPending.current = true;
    if (refreshPromise.current) return refreshPromise.current;

    const request = async () => {
      while (refreshPending.current && active.current) {
        refreshPending.current = false;
        const id = ++requestId.current;
        try {
          const [nextAccounts, nextSetup, nextProviders] = await loadAccountSnapshot(repository);
          if (!active.current || id !== requestId.current) continue;
          setAccounts(nextAccounts);
          setSetup(nextSetup);
          setProviders(nextProviders);
          setLoadError(null);
        } catch (reason) {
          if (active.current && id === requestId.current) {
            setLoadError(errorMessage(reason, "Unable to load account settings."));
          }
        } finally {
          if (active.current && id === requestId.current) setLoading(false);
        }
      }
    };

    const pending = request().finally(() => {
      if (refreshPromise.current === pending) refreshPromise.current = null;
    });
    refreshPromise.current = pending;
    return pending;
  }, [repository]);

  const actions = useCalendarAccountActions(repository, refresh, active);

  useEffect(() => {
    active.current = true;

    let disposed = false;
    let unlisten: (() => void) | undefined;

    void (async () => {
      try {
        const cleanup = await repository.subscribe(() => {
          if (!disposed) void refresh();
        });
        if (disposed) cleanup();
        else unlisten = cleanup;
      } catch {
        if (!disposed) setSubscriptionError("Live account status refresh is unavailable.");
      } finally {
        if (!disposed) void refresh();
      }
    })();

    return () => {
      disposed = true;
      active.current = false;
      invalidateRequest(requestId);
      refreshPending.current = false;
      unlisten?.();
    };
  }, [repository, refresh]);

  return {
    accounts,
    providers,
    setup,
    loading,
    loadError,
    subscriptionError,
    refresh,
    ...actions,
    reconnect: (accountId: string, manageCalendars?: boolean) =>
      actions.reconnect(
        accountId,
        manageCalendars,
        accounts.find((account) => account.id === accountId)?.provider,
      ),
  };
}

function invalidateRequest(requestId: { current: number }) {
  requestId.current++;
}
