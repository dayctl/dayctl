import { Button } from "../../../../design-system/components";
import { isApplePlatform } from "../../../../app/keyboard/applicationShortcuts";

interface EventEditorFooterProps {
  mode: "create" | "edit" | "series";
  saving: boolean;
  canSubmit: boolean;
  escapeCloses: boolean;
  onCancel: () => void;
}

const SAVE_LABELS = {
  create: "Create event",
  edit: "Save changes",
  series: "Repeating event saved",
} as const;

export function EventEditorFooter({
  mode,
  saving,
  canSubmit,
  escapeCloses,
  onCancel,
}: EventEditorFooterProps) {
  const apple = isApplePlatform();
  const saveShortcut = apple ? "⌘ ↵" : "Ctrl ↵";

  return (
    <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 p-3">
      <Button
        data-editor-field="cancel"
        type="button"
        variant="quiet"
        disabled={saving}
        title={escapeCloses ? "Escape" : undefined}
        onClick={onCancel}
      >
        Cancel
        {escapeCloses && (
          <kbd
            className="ml-1.5 font-mono text-xs font-normal opacity-60 pointer-coarse:hidden"
            aria-hidden="true"
          >
            Esc
          </kbd>
        )}
      </Button>

      <Button
        data-editor-field="save"
        type="submit"
        variant="accent"
        title={apple ? "Command + Enter" : "Control + Enter"}
        aria-keyshortcuts="Meta+Enter Control+Enter"
        disabled={!canSubmit || saving}
      >
        {saving ? "Saving…" : SAVE_LABELS[mode]}

        {!saving && (
          <kbd
            className="ml-1.5 font-mono text-xs font-normal opacity-60 pointer-coarse:hidden"
            aria-hidden="true"
          >
            {saveShortcut}
          </kbd>
        )}
      </Button>
    </footer>
  );
}
