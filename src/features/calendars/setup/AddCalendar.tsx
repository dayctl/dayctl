import { useEffect, useRef, useState } from "react";
import type { DialogContentProps } from "@radix-ui/react-dialog";

import { Dialog } from "../../../design-system/components";
import { useOptionalCalendarAccounts } from "../../accounts/hooks/CalendarAccountsProvider";
import { CalendarServiceIcon } from "../CalendarServiceIcon";
import type { CalendarRepository } from "../calendarRepository";
import { AddCalendarChoice } from "./AddCalendarChoice";
import { AddCalendarImport } from "./AddCalendarImport";
import { AddCalendarLocal } from "./AddCalendarLocal";
import { AddCalendarServer } from "./AddCalendarServer";
import { AddCalendarSignIn } from "./AddCalendarSignIn";
import { AddCalendarSubscription } from "./AddCalendarSubscription";
import { AddCalendarSelection } from "./AddCalendarSelection";
import { getHeading } from "./addCalendarHeading";
import { getSetupServices, isServerPreset } from "./calendarServices";
import type { SetupServiceId } from "./calendarServices";
import type { SetupView } from "./calendarSetupContext";
import type { TransferRepository } from "./transfer.types";

interface AddCalendarProps {
  view: SetupView;
  calendarRepository: CalendarRepository;
  transferRepository?: TransferRepository;
  onViewChange: (view: SetupView) => void;
  onClose: () => void;
  onCloseAutoFocus: DialogContentProps["onCloseAutoFocus"];
}

export function AddCalendar({
  view,
  calendarRepository,
  transferRepository,
  onViewChange,
  onClose,
  onCloseAutoFocus,
}: AddCalendarProps) {
  const accounts = useOptionalCalendarAccounts();
  const [startedWithChoice] = useState(view.id === "choice");
  const [busy, setBusy] = useState(false);
  const services = getSetupServices(accounts?.providers ?? [], transferRepository !== undefined);
  const { title, description, service } = getHeading(view);
  const signingIn = view.id === "signIn";
  const step = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const find = (selector: string) => step.current?.querySelector<HTMLElement>(selector);
    (find("input") ?? find("[data-primary]") ?? find("button"))?.focus();
  }, [view.id]);

  const shared = {
    onBusyChange: setBusy,
    onBack: startedWithChoice ? () => onViewChange({ id: "choice" }) : undefined,
    onClose,
    onConnected:
      startedWithChoice && service
        ? () =>
            onViewChange({
              id: "calendars",
              service,
              known: accounts?.accounts.map((account) => account.id) ?? [],
            })
        : undefined,
  };

  function choose(id: SetupServiceId) {
    if (id === "google" || id === "outlook") onViewChange({ id: "signIn", service: id });
    else if (isServerPreset(id)) onViewChange({ id: "server", preset: id });
    else onViewChange({ id });
  }

  function requestClose() {
    if (signingIn && busy) void accounts?.cancel();
    else if (busy) return;
    onClose();
  }

  return (
    <Dialog
      open
      wide={view.id === "import"}
      title={title}
      icon={service && <CalendarServiceIcon service={service} />}
      description={description}
      showCloseButton={false}
      onCloseAutoFocus={onCloseAutoFocus}
      onOpenChange={(open) => {
        if (!open) requestClose();
      }}
    >
      <div ref={step}>
        {view.id === "choice" && (
          <AddCalendarChoice
            services={services}
            loading={accounts?.loading ?? false}
            disabled={Boolean(accounts?.operation)}
            onChoose={choose}
          />
        )}
        {view.id === "signIn" && accounts && (
          <AddCalendarSignIn accounts={accounts} service={view.service} {...shared} />
        )}
        {view.id === "server" && accounts && (
          <AddCalendarServer
            accounts={accounts}
            preset={view.preset}
            initial={{ url: view.url ?? "", username: view.username ?? "" }}
            {...shared}
          />
        )}
        {view.id === "subscription" && accounts && (
          <AddCalendarSubscription accounts={accounts} {...shared} />
        )}
        {view.id === "calendars" && accounts && (
          <AddCalendarSelection
            accounts={accounts}
            repository={calendarRepository}
            known={view.known}
            onClose={onClose}
          />
        )}
        {view.id === "local" && <AddCalendarLocal repository={calendarRepository} {...shared} />}
        {view.id === "import" && transferRepository && (
          <AddCalendarImport
            repository={transferRepository}
            calendarRepository={calendarRepository}
            file={view.file}
            {...shared}
          />
        )}
      </div>
    </Dialog>
  );
}
