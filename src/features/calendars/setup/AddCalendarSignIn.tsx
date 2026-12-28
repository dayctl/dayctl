import { useEffect, useRef, useState } from "react";

import type { CalendarAccountsController } from "../../accounts/account.types";
import { Button } from "../../../design-system/components";
import type { AddCalendarStepProps } from "./addCalendarStep.types";
import { AddCalendarFooter } from "./AddCalendarFooter";
import { AddCalendarSignInDisclosure } from "./AddCalendarSignInDisclosure";

interface AddCalendarSignInProps extends AddCalendarStepProps {
  accounts: CalendarAccountsController;
  service: "google" | "outlook";
}

export function AddCalendarSignIn({
  accounts,
  service,
  onBusyChange,
  onBack,
  onClose,
  onConnected = onClose,
}: AddCalendarSignInProps) {
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function signIn() {
    setWaiting(true);
    setFailed(false);
    onBusyChange(true);
    const connected = await (service === "google" ? accounts.connect() : accounts.connectOutlook());
    onBusyChange(false);
    if (!mounted.current) return;
    setWaiting(false);
    if (connected) onConnected();
    else setFailed(true);
  }

  return (
    <div className="grid gap-3">
      {service === "google" && <AddCalendarSignInDisclosure />}
      {waiting && (
        <p className="m-0 text-sm text-secondary" role="status">
          {accounts.canceling ? "Canceling…" : "Waiting for you to finish in the browser…"}
        </p>
      )}
      <AddCalendarFooter
        error={failed ? (accounts.operationError ?? "Sign-in did not finish.") : null}
        onBack={waiting ? undefined : onBack}
        onClose={() => {
          if (waiting) void accounts.cancel();
          onClose();
        }}
      >
        <Button variant="accent" primary disabled={waiting} onClick={() => void signIn()}>
          {failed ? "Try again" : "Open browser"}
        </Button>
      </AddCalendarFooter>
    </div>
  );
}
