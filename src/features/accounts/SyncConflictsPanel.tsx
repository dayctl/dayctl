import { useCallback, useEffect, useRef, useState } from "react";
import { Separator } from "../../design-system/components";
import type { SyncConflict } from "./account.types";
import type { ConflictRepository } from "./conflictRepository";
import { SidebarPanelHeader } from "../../app/layouts/SidebarPanelHeader";
import { SyncConflictInspector } from "./SyncConflictInspector";
import { formatEventTitle } from "../../shared/formatters";

interface SyncConflictsPanelProps {
  repository: ConflictRepository;
  accountId?: string;
  onBack: () => void;
}

export function SyncConflictsPanel({ repository, accountId, onBack }: SyncConflictsPanelProps) {
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [selected, setSelected] = useState<{
    conflict: SyncConflict;
    anchor: HTMLElement | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const listRef = useRef<HTMLDivElement>(null);
  const requestId = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++requestId.current;
    try {
      const next = await repository.list(accountId);
      if (request !== requestId.current) return;
      setConflicts(next);
      setSelected((current) =>
        current?.conflict.summary.state === "queued" &&
        !next.some((conflict) => conflict.summary.id === current.conflict.summary.id)
          ? {
              ...current,
              conflict: {
                ...current.conflict,
                summary: { ...current.conflict.summary, state: "completed" },
              },
            }
          : current,
      );
      setError(null);
    } catch (reason) {
      if (request !== requestId.current) return;
      setError(reason instanceof Error ? reason.message : "Unable to load conflicts.");
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [repository, accountId]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    const subscription = repository.subscribe(() => {
      if (!disposed) void refresh();
    });
    void subscription
      .then((cleanup) => {
        if (disposed) cleanup();
        else {
          unlisten = cleanup;
          void refresh();
        }
      })
      .catch((reason: unknown) => {
        if (!disposed) {
          setError(
            reason instanceof Error ? reason.message : "Unable to subscribe to conflict updates.",
          );
          void refresh();
        }
      });
    return () => {
      disposed = true;
      requestId.current += 1;
      unlisten?.();
    };
  }, [repository, refresh]);

  async function inspect(conflict: SyncConflict, anchor: HTMLElement) {
    try {
      setSelected({ conflict: await repository.get(conflict.summary.id), anchor });
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load this conflict.");
    }
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label="Synchronization issues">
      <SidebarPanelHeader
        title="Synchronization issues"
        backLabel="Back to accounts"
        onBack={onBack}
      />
      <div
        ref={listRef}
        tabIndex={-1}
        className="settings-panel__body min-w-0 focus-visible:bg-focus-background"
      >
        {loading && conflicts.length === 0 && (
          <p role="status" className="text-xs text-secondary">
            Loading conflicts…
          </p>
        )}
        {!loading && conflicts.length === 0 && !error && (
          <p className="text-xs text-secondary">No unresolved conflicts.</p>
        )}
        {error && (
          <p role="alert" className="break-words text-xs text-danger">
            {error}
          </p>
        )}
        {conflicts.map((conflict, index) => (
          <div key={conflict.summary.id} className="min-w-0">
            {index > 0 && <Separator className="my-2" />}
            <button
              type="button"
              className="w-full min-w-0 rounded-control p-2 text-left hover:bg-surface-hover focus-visible:bg-focus-background"
              onClick={(event) => void inspect(conflict, event.currentTarget)}
            >
              <span className="block truncate text-sm font-medium">
                {formatEventTitle(conflict.summary.title)}
              </span>
              <span className="block truncate text-xs text-secondary">
                {conflict.summary.calendarName} · {conflict.summary.accountEmail}
              </span>
              <span className="block text-xs text-secondary">
                {conflict.summary.state === "queued"
                  ? "Resolution pending synchronization"
                  : conflict.summary.state === "failed"
                    ? "Resolution needs attention"
                    : "Review changes"}
              </span>
            </button>
          </div>
        ))}
      </div>
      {selected && (
        <SyncConflictInspector
          conflict={selected.conflict}
          anchor={selected.anchor}
          repository={repository}
          onClose={() => setSelected(null)}
          onQueued={() =>
            setSelected(
              (value) =>
                value && {
                  ...value,
                  conflict: {
                    ...value.conflict,
                    summary: { ...value.conflict.summary, state: "queued" },
                  },
                },
            )
          }
          onUpdated={(conflict) => setSelected((value) => (value ? { ...value, conflict } : value))}
          onCompleted={() => {
            setSelected(null);
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (selected.anchor?.isConnected) selected.anchor.focus({ preventScroll: true });
            else listRef.current?.focus();
          }}
          onRefresh={refresh}
        />
      )}
    </section>
  );
}
