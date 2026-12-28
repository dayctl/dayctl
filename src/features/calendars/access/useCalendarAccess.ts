import { useCallback, useEffect, useRef, useState } from "react";

import type { AccessChange, AccessRule } from "../calendar.types";
import type { CalendarRepository } from "../calendarRepository";
import { findRule, getRoleLabel } from "./accessRoles";

export type AccessInvitation = Omit<Extract<AccessChange, { kind: "invite" }>, "kind">;

export interface AccessResult {
  status: "waiting" | "shared" | "unchanged" | "failed";
  message: string;
}

const describe = (reason: unknown, fallback: string) =>
  reason instanceof Error ? reason.message : fallback;

export function useCalendarAccess(
  access: NonNullable<CalendarRepository["access"]>,
  calendarId: string,
  enabled: boolean,
) {
  const [rules, setRules] = useState<Readonly<Record<string, AccessRule[]>>>({});
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<ReadonlyMap<string, AccessResult>>(new Map());
  const [invitation, setInvitation] = useState<AccessInvitation | null>(null);
  const active = useRef(true);

  const store = useCallback((id: string, loaded: AccessRule[]) => {
    if (active.current) setRules((current) => ({ ...current, [id]: loaded }));
  }, []);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let current = true;
    access(calendarId).then(
      (loaded) => current && store(calendarId, loaded),
      (reason: unknown) =>
        current &&
        setError({ id: calendarId, message: describe(reason, "Unable to load who has access.") }),
    );
    return () => {
      current = false;
    };
  }, [access, calendarId, enabled, store]);

  async function change(next: AccessChange) {
    setBusy(true);
    setError(null);
    try {
      store(calendarId, await access(calendarId, next));
    } catch (reason) {
      setError({
        id: calendarId,
        message: describe(reason, "Unable to change who has access."),
      });
    } finally {
      setBusy(false);
    }
  }

  async function shareOne(id: string, next: AccessInvitation): Promise<AccessResult> {
    try {
      const existing = findRule(await access(id), next.address);
      if (existing) {
        return {
          status: "unchanged",
          message: `Already shared: ${getRoleLabel(existing.role)}. Nothing changed.`,
        };
      }
      store(id, await access(id, { kind: "invite", ...next }));
      return { status: "shared", message: `Shared: ${getRoleLabel(next.role)}` };
    } catch (reason) {
      return { status: "failed", message: describe(reason, "Unable to share this calendar.") };
    }
  }

  async function share(ids: readonly string[], next: AccessInvitation): Promise<boolean> {
    let complete = true;
    const report = (id: string, result: AccessResult) =>
      active.current && setResults((current) => new Map(current).set(id, result));

    setBusy(true);
    setError(null);
    setInvitation(next);
    setResults(
      (current) =>
        new Map([
          ...(next === invitation ? current : []),
          ...ids.map((id) => [id, { status: "waiting", message: "Waiting…" }] as const),
        ]),
    );
    for (const id of ids) {
      if (!active.current) return false;
      const result = await shareOne(id, next);
      report(id, result);
      complete &&= result.status !== "failed";
    }
    setBusy(false);
    return complete;
  }

  function retry() {
    const failed = [...results].filter(([, { status }]) => status === "failed");
    if (invitation)
      void share(
        failed.map(([id]) => id),
        invitation,
      );
  }

  return {
    rules: rules[calendarId] ?? null,
    error: error?.id === calendarId ? error.message : null,
    busy,
    results,
    invitation,
    change,
    share,
    retry,
  };
}
