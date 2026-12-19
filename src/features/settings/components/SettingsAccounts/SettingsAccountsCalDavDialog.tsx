import { useState } from "react";
import type { FormEvent } from "react";

import type { CalDavLogin } from "../../../accounts/account.types";
import { Button, Dialog, Input } from "../../../../design-system/components";

interface SettingsAccountsCalDavDialogProps {
  initial: Pick<CalDavLogin, "url" | "username">;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (login: CalDavLogin) => Promise<boolean>;
}

export function SettingsAccountsCalDavDialog({
  initial,
  busy,
  error,
  onClose,
  onSubmit,
}: SettingsAccountsCalDavDialogProps) {
  const [login, setLogin] = useState<CalDavLogin>({ ...initial, password: "" });
  const [submitted, setSubmitted] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (await onSubmit(login)) onClose();
  }

  const field = (name: keyof CalDavLogin, label: string, type: string, placeholder?: string) => (
    <label className="grid gap-1 text-sm text-secondary">
      {label}
      <Input
        type={type}
        value={login[name]}
        placeholder={placeholder}
        required
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        disabled={busy}
        onChange={(event) => setLogin({ ...login, [name]: event.target.value })}
      />
    </label>
  );

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title="Connect CalDAV account"
      description="Your password is stored in the macOS Keychain. Use an app password if your server offers one."
      showCloseButton={false}
    >
      <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
        {field("url", "Server address", "url", "https://calendar.example.com")}
        {field("username", "User name", "text")}
        {field("password", "Password", "password")}
        {submitted && error && (
          <p className="m-0 break-words text-xs text-danger" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="quiet" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="accent" primary disabled={busy}>
            {busy ? "Connecting…" : "Connect"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
