import { Button, Dialog } from "../../../../design-system/components";
import type { KeyboardProfile } from "../../../../app/keyboard/keymap";

interface SettingsKeymapResetProps {
  profile: KeyboardProfile;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReset: () => void;
}

export function SettingsKeymapReset({
  profile,
  open,
  onOpenChange,
  onReset,
}: SettingsKeymapResetProps) {
  const label = profile === "vim" ? "Vim" : "Standard";

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Reset ${label} shortcuts?`}
      description={`Every customized ${label} shortcut returns to its default. The other keymap is not changed.`}
      showCloseButton={false}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        document.querySelector<HTMLElement>('[aria-label="Keybinding options"]')?.focus();
      }}
    >
      <div className="flex justify-end gap-2">
        <Button variant="quiet" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button
          variant="accent"
          primary
          onClick={() => {
            onOpenChange(false);
            onReset();
          }}
        >
          Reset
        </Button>
      </div>
    </Dialog>
  );
}
