import { useId, useState } from "react";

import { Button, Checkbox } from "../../../../design-system/components";
import type {
  Invitation,
  InvitationAnswer,
  InvitationResponse,
} from "../../repositories/eventRepository";

const ANSWERS: readonly { value: InvitationResponse; label: string }[] = [
  { value: "accepted", label: "Accept" },
  { value: "tentative", label: "Maybe" },
  { value: "declined", label: "Decline" },
];

const STATUS = {
  pending: "Your answer is waiting to be sent.",
  outdated: "The event changed after you answered, so nothing was sent. Check it and answer again.",
  failed: "Your answer was not accepted. Try again.",
};

interface EventDetailsInvitationReplyProps {
  invitation: Invitation;
  seriesOnly: boolean;
  busy: boolean;
  onRespond: (answer: InvitationAnswer) => void;
  onWithdraw: () => void;
}

export function EventDetailsInvitationReply({
  invitation,
  seriesOnly,
  busy,
  onRespond,
  onWithdraw,
}: EventDetailsInvitationReplyProps) {
  const id = useId();
  const [notify, setNotify] = useState(true);
  const [wholeSeries, setWholeSeries] = useState(false);
  const { stored, notificationOptional, canRespond, repeats } = invitation;
  const current =
    stored && stored.status !== "outdated" ? stored.response : (invitation.response ?? null);

  const option = (
    name: string,
    label: string,
    checked: boolean,
    onChange: (checked: boolean) => void,
  ) => (
    <div className="flex items-center gap-2">
      <Checkbox
        id={`${id}-${name}`}
        aria-label={label}
        checked={checked}
        disabled={busy}
        onCheckedChange={(next) => onChange(next === true)}
      />
      <label htmlFor={`${id}-${name}`} className="cursor-pointer">
        {label}
      </label>
    </div>
  );

  return (
    <div className="grid gap-2 py-1 text-sm">
      {canRespond && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Your answer">
            {ANSWERS.map(({ value, label }) => (
              <Button
                key={value}
                size="compact"
                variant={current === value ? "accent" : "neutral"}
                aria-pressed={current === value}
                disabled={busy}
                onClick={() =>
                  onRespond({
                    response: value,
                    notify: notify || !notificationOptional,
                    wholeSeries: seriesOnly || (repeats && wholeSeries),
                  })
                }
              >
                {label}
              </Button>
            ))}
          </div>
          {notificationOptional && option("notify", "Email the organizer", notify, setNotify)}
          {repeats &&
            !seriesOnly &&
            option("series", "Answer for all events in the series", wholeSeries, setWholeSeries)}
          {(!notificationOptional || seriesOnly) && (
            <p className="m-0 text-xs text-secondary">
              {[
                seriesOnly && "Your answer applies to the whole series.",
                !notificationOptional && "The calendar server tells the organizer.",
              ]
                .filter(Boolean)
                .join(" ")}
            </p>
          )}
        </>
      )}
      {stored && (
        <div className="flex flex-wrap items-center gap-2" role="status">
          <span className={stored.status === "pending" ? "text-secondary" : "text-warning"}>
            {STATUS[stored.status]}
          </span>
          <Button size="compact" variant="quiet" disabled={busy} onClick={onWithdraw}>
            {stored.status === "pending" ? "Undo" : "Dismiss"}
          </Button>
        </div>
      )}
    </div>
  );
}
