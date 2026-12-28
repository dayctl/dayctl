import { useState } from "react";
import type { FormEvent } from "react";

import type { CalDavLogin, CalendarAccountsController } from "../../accounts/account.types";
import { Button, Input } from "../../../design-system/components";
import type { AddCalendarStepProps } from "./addCalendarStep.types";
import { AddCalendarFooter } from "./AddCalendarFooter";
import { getServerAddress, SERVER_PRESETS } from "./calendarServices";
import type { ServerPresetId } from "./calendarServices";

interface AddCalendarServerProps extends AddCalendarStepProps {
  accounts: Pick<CalendarAccountsController, "connectCalDav" | "operationError">;
  preset: ServerPresetId;
  initial: Pick<CalDavLogin, "url" | "username">;
}

export function AddCalendarServer({
  accounts,
  preset,
  initial,
  onBusyChange,
  onBack,
  onClose,
  onConnected = onClose,
}: AddCalendarServerProps) {
  const [login, setLogin] = useState<CalDavLogin>({ ...initial, password: "" });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const updating = initial.url !== "";
  const { address, addressHint, usernameLabel, passwordLabel, help } = SERVER_PRESETS[preset];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFailed(false);
    onBusyChange(true);
    const connected = await accounts.connectCalDav({
      ...login,
      url: updating ? initial.url : getServerAddress(preset, login.url),
    });
    onBusyChange(false);
    setBusy(false);
    if (connected) onConnected();
    else setFailed(true);
  }

  const field = (name: keyof CalDavLogin, label: string, type: string, locked = false) => (
    <label className="grid gap-1 text-sm text-secondary">
      {label}
      <Input
        type={type}
        value={login[name]}
        placeholder={name === "url" ? addressHint : undefined}
        required
        readOnly={locked}
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        disabled={busy}
        onChange={(event) => setLogin({ ...login, [name]: event.target.value })}
      />
    </label>
  );

  return (
    <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
      {(updating || !address) && field("url", "Server address", "text", updating)}
      {field("username", usernameLabel, "text", updating)}
      {field("password", passwordLabel, "password")}
      {help && (
        <details className="text-sm text-secondary">
          <summary className="w-fit cursor-pointer rounded-sm text-primary focus-visible:bg-focus-background">
            Where do I get this password?
          </summary>
          <p className="m-0 mt-1">{help}</p>
        </details>
      )}
      {busy && (
        <p className="m-0 text-sm text-secondary" role="status">
          Signing in and finding calendars…
        </p>
      )}
      <AddCalendarFooter
        busy={busy}
        error={failed ? accounts.operationError : null}
        onBack={onBack}
        onClose={onClose}
      >
        <Button type="submit" variant="accent" primary disabled={busy}>
          {busy ? "Connecting…" : "Connect"}
        </Button>
      </AddCalendarFooter>
    </form>
  );
}
