import { useState } from "react";
import type { FormEvent } from "react";

import type { CalendarAccountsController } from "../../accounts/account.types";
import { Button, Input } from "../../../design-system/components";
import type { AddCalendarStepProps } from "./addCalendarStep.types";
import { AddCalendarFooter } from "./AddCalendarFooter";

interface AddCalendarSubscriptionProps extends AddCalendarStepProps {
  accounts: Pick<CalendarAccountsController, "subscribe" | "operationError">;
}

export function AddCalendarSubscription({
  accounts,
  onBusyChange,
  onBack,
  onClose,
}: AddCalendarSubscriptionProps) {
  const [url, setUrl] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "failed" | "privateNetwork">("idle");
  const busy = state === "busy";
  const confirming = state === "privateNetwork";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setState("busy");
    onBusyChange(true);
    const outcome = await accounts.subscribe(url.trim(), confirming);
    onBusyChange(false);
    if (outcome === "subscribed") onClose();
    else setState(outcome);
  }

  return (
    <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
      <label className="grid gap-1 text-sm text-secondary">
        Calendar address
        <Input
          type="text"
          value={url}
          placeholder="https://example.com/calendar.ics"
          required
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          disabled={busy}
          onChange={(event) => {
            setUrl(event.target.value);
            setState("idle");
          }}
        />
      </label>
      {confirming && (
        <p className="m-0 text-sm text-warning" role="alert">
          This address is on a private network. Only continue if you know this server. dayctl will
          keep connecting to it, and to no other private address.
        </p>
      )}
      <AddCalendarFooter
        busy={busy}
        error={state === "failed" ? accounts.operationError : null}
        onBack={onBack}
        onClose={onClose}
      >
        <Button type="submit" variant="accent" primary disabled={busy}>
          {busy ? "Checking…" : confirming ? "Allow and subscribe" : "Subscribe"}
        </Button>
      </AddCalendarFooter>
    </form>
  );
}
