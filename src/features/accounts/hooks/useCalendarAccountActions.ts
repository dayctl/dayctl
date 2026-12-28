import { useRef, useState } from "react";
import type { MutableRefObject } from "react";

import type { CalDavLogin, CalendarSyncReport, SubscriptionOutcome } from "../account.types";
import type { AccountRepository } from "../accountRepository";
import { isSigningIn } from "../accountOperation";
import { errorMessage, useAccountOperation } from "./useAccountOperation";

export function useCalendarAccountActions(
  repository: AccountRepository,
  refresh: () => Promise<void>,
  active: MutableRefObject<boolean>,
) {
  const {
    operation,
    operationError,
    notice,
    operationRef,
    runOperation,
    advance,
    setOperationError,
    setNotice,
  } = useAccountOperation(repository, refresh, active);
  const [canceling, setCanceling] = useState(false);
  const cancelingRef = useRef(false);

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

  function connectOutlook() {
    return runOperation(
      { kind: "connectOutlook" },
      async () => {
        await repository.connectOutlook();
      },
      "Unable to connect Outlook account.",
    );
  }

  async function subscribe(url: string, allowPrivate: boolean): Promise<SubscriptionOutcome> {
    let privateNetwork = false;
    const subscribed = await runOperation(
      { kind: "subscribe" },
      async () => {
        try {
          await repository.subscribeCalendar(url, allowPrivate);
          return true;
        } catch (reason) {
          privateNetwork =
            reason instanceof Error &&
            "code" in reason &&
            reason.code === "SUBSCRIPTION_PRIVATE_NETWORK";
          if (privateNetwork) return false;
          throw reason;
        }
      },
      "Unable to add this calendar.",
    );

    return subscribed ? "subscribed" : privateNetwork ? "privateNetwork" : "failed";
  }

  function reconnect(accountId: string, manageCalendars?: boolean, provider = "google") {
    return runOperation(
      { kind: "reconnect", accountId },
      async () => {
        await (provider === "outlook"
          ? repository.connectOutlook(accountId)
          : repository.reconnect(accountId, manageCalendars));
      },
      "Unable to reconnect this account.",
    );
  }

  async function cancel() {
    if (!isSigningIn(operationRef.current)) return;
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

  function disconnect(accountId: string, discardChanges?: number) {
    const operationId = crypto.randomUUID();
    return runOperation(
      { kind: "disconnect", accountId, operationId, stage: "waitingForSynchronization" },
      async () => {
        const revoked = await repository.disconnect(accountId, operationId, discardChanges);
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
      advance({ ...current, stage: "disconnecting" });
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
    connectOutlook,
    subscribe,
    reconnect,
    cancel,
    synchronize,
    disconnect,
    cancelDisconnect,
  };
}
