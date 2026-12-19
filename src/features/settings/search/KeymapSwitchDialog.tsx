import { Button, Dialog } from "../../../design-system/components";
import type { SettingsSearchResult } from "./settingsSearch.types";

interface KeymapSwitchDialogProps {
  result: SettingsSearchResult | null;
  onConfirm: (result: SettingsSearchResult) => void;
  onCancel: () => void;
}

export function KeymapSwitchDialog({ result, onConfirm, onCancel }: KeymapSwitchDialogProps) {
  const label = result?.keymap?.profile === "vim" ? "Vim" : "Standard";

  return (
    <Dialog
      open={result !== null}
      onOpenChange={(open) => !open && onCancel()}
      title={`Switch to the ${label} keymap?`}
      description={`This shortcut belongs to the ${label} keymap. Showing it makes ${label} your active keymap.`}
      showCloseButton={false}
      onCloseAutoFocus={(event) => event.preventDefault()}
    >
      <div className="flex justify-end gap-2">
        <Button variant="quiet" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="accent" primary autoFocus onClick={() => result && onConfirm(result)}>
          Switch and show
        </Button>
      </div>
    </Dialog>
  );
}
