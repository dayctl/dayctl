import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { Trash2 } from "lucide-react";
import { isApplePlatform } from "../../../../app/keyboard/applicationShortcuts";
import { Button } from "../../../../design-system/components";
import type { MutationScope } from "../../event.types";
import { errorMessage } from "../../utils/errorMessage";
import { EventScopeOptions, firstAvailableScope } from "./EventScopeOptions";
import type { UnavailableScopes } from "./EventScopeOptions";
import { EventDetailsEditButton } from "./EventDetailsEditButton";

interface EventDetailsActionsProps {
  title: string;
  readOnly?: boolean;
  lockedNotice?: string;
  confirmDelete: boolean;
  repeating?: boolean;
  unavailableScopes?: UnavailableScopes;
  busyRef: RefObject<boolean>;
  onEdit: () => void;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
  onDelete: (scope: MutationScope) => Promise<void>;
}

export function EventDetailsActions({
  title,
  readOnly = false,
  lockedNotice,
  confirmDelete,
  repeating = false,
  unavailableScopes = {},
  busyRef,
  onEdit,
  onRequestDelete,
  onCancelDelete,
  onDelete,
}: EventDetailsActionsProps) {
  const cancelDeleteRef = useRef<HTMLDivElement>(null);
  const deleteButtonRef = useRef<HTMLDivElement>(null);
  const wasConfirmingDelete = useRef(false);
  const footerRef = useRef<HTMLElement>(null);

  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [scope, setScope] = useState<MutationScope>(() => firstAvailableScope(unavailableScopes));

  const { vimEnabled } = usePreferences().preferences;
  const showVimHints = vimEnabled && !deleting;
  const apple = isApplePlatform();
  const deleteShortcut = apple ? "⌘ ↵" : "Ctrl ↵";

  function handleDelete() {
    if (busyRef.current) {
      return;
    }

    busyRef.current = true;
    setDeleting(true);
    setError("");

    onDelete(repeating ? scope : "occurrence").then(
      () => {
        busyRef.current = false;
      },
      (error: unknown) => {
        busyRef.current = false;
        setDeleting(false);
        setError(errorMessage(error, "Unable to delete event."));
      },
    );
  }

  function handleDeleteShortcut(event: KeyboardEvent) {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.key !== "Enter" ||
      event.metaKey === event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    ) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    if (!event.repeat && !deleting && !busyRef.current) {
      handleDelete();
    }
  }

  useEffect(() => {
    if (!confirmDelete || readOnly) return;

    const dialog = footerRef.current?.closest<HTMLElement>('[role="dialog"]');
    dialog?.addEventListener("keydown", handleDeleteShortcut);

    return () => dialog?.removeEventListener("keydown", handleDeleteShortcut);
  });

  useLayoutEffect(() => {
    if (confirmDelete) {
      cancelDeleteRef.current?.querySelector("button")?.focus({ preventScroll: true });

      wasConfirmingDelete.current = true;
    } else if (wasConfirmingDelete.current) {
      deleteButtonRef.current?.querySelector("button")?.focus({ preventScroll: true });

      wasConfirmingDelete.current = false;
    }
  }, [confirmDelete]);

  if (readOnly) {
    return null;
  }

  return (
    <footer
      ref={footerRef}
      className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 pb-3 pt-2"
    >
      {error && (
        <p className="m-0 w-full text-sm text-danger" role="alert">
          {error}
        </p>
      )}

      {confirmDelete ? (
        <div className="flex w-full flex-col gap-3">
          <p className="m-0 break-words text-sm" role="alert">
            Delete “{title}”?
          </p>

          {repeating && (
            <EventScopeOptions
              value={scope}
              unavailable={unavailableScopes}
              disabled={deleting}
              onChange={setScope}
            />
          )}

          <div className="flex items-center justify-end gap-2">
            <div ref={cancelDeleteRef}>
              <Button
                variant="neutral"
                disabled={deleting}
                aria-keyshortcuts={deleting ? undefined : "Escape"}
                onClick={onCancelDelete}
              >
                Cancel
                {!deleting && (
                  <kbd
                    className="font-mono text-xs font-normal opacity-60 pointer-coarse:hidden"
                    aria-hidden="true"
                  >
                    Esc
                  </kbd>
                )}
              </Button>
            </div>

            <Button
              variant="danger"
              disabled={deleting}
              title={apple ? "Command + Enter" : "Control + Enter"}
              aria-keyshortcuts={deleting ? undefined : "Meta+Enter Control+Enter"}
              onClick={handleDelete}
            >
              {deleting ? "Deleting…" : "Delete"}

              {!deleting && (
                <kbd
                  className="font-mono text-xs font-normal opacity-60 pointer-coarse:hidden"
                  aria-hidden="true"
                >
                  {deleteShortcut}
                </kbd>
              )}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div ref={deleteButtonRef}>
            <Button
              variant="quiet"
              size="compact"
              aria-label="Delete event"
              title={showVimHints ? "Delete event (x)" : "Delete event"}
              aria-keyshortcuts={showVimHints ? "X" : undefined}
              className="hover:text-danger"
              disabled={deleting || readOnly}
              onClick={onRequestDelete}
            >
              <Trash2 className="size-icon-md" aria-hidden="true" />

              {showVimHints && (
                <kbd
                  className="font-mono text-xs font-normal opacity-60 pointer-coarse:hidden"
                  aria-hidden="true"
                >
                  x
                </kbd>
              )}
            </Button>
          </div>

          <EventDetailsEditButton
            lockedNotice={lockedNotice}
            showVimHints={showVimHints}
            disabled={deleting || readOnly}
            onEdit={onEdit}
          />
        </>
      )}
    </footer>
  );
}
