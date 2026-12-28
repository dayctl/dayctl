import { Mail, Users, Video } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "../../../../design-system/components";
import type { CalendarProvider } from "../../../calendars/calendar.types";
import type { CalendarEvent } from "../../event.types";
import type { Invitation, InvitationRepository } from "../../repositories/eventRepository";
import { errorMessage } from "../../utils/errorMessage";
import { describePerson, getMeetingHost } from "../../utils/invitation";
import { EventDetailsGuests } from "./EventDetailsGuests";
import { EventDetailsInvitationReply } from "./EventDetailsInvitationReply";
import { EventPropertyRow } from "./EventPropertyRow";

interface EventDetailsInvitationProps {
  event: CalendarEvent;
  source: CalendarProvider;
  repository: InvitationRepository;
}

export function EventDetailsInvitation({ event, source, repository }: EventDetailsInvitationProps) {
  const eventId = event.occurrence?.seriesId ?? event.id;
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;

    repository.get(eventId).then(
      (loaded) => active && setInvitation(loaded),
      () => active && setError("Unable to load the guests."),
    );
    return () => {
      active = false;
    };
  }, [repository, eventId, event]);

  async function run(task: () => Promise<Invitation | null>) {
    setBusy(true);
    setError(null);
    try {
      setInvitation(await task());
    } catch (reason) {
      setError(errorMessage(reason, "Unable to save your answer."));
    } finally {
      setBusy(false);
    }
  }

  const failure = error && (
    <p className="m-0 text-sm text-danger" role="alert">
      {error}
    </p>
  );

  if (!invitation) return failure;

  const { organizer, attendees, meetingUrl } = invitation;

  return (
    <>
      {meetingUrl && (
        <EventPropertyRow icon={Video} label="Meeting">
          <Button
            size="compact"
            title={meetingUrl}
            onClick={() =>
              void repository
                .openMeeting(eventId)
                .catch((reason: unknown) =>
                  setError(errorMessage(reason, "Unable to open this link.")),
                )
            }
          >
            Join meeting
          </Button>
          <span className="min-w-0 truncate text-secondary">{getMeetingHost(meetingUrl)}</span>
        </EventPropertyRow>
      )}
      {organizer && attendees.length > 0 && (
        <EventPropertyRow icon={Mail} label="Organizer">
          <span className="min-w-0 break-words" title={organizer.email ?? undefined}>
            {organizer.me ? "You organize this" : `Invited by ${describePerson(organizer)}`}
          </span>
        </EventPropertyRow>
      )}
      {attendees.length > 0 && (
        <EventPropertyRow icon={Users} label="Guests">
          <EventDetailsGuests attendees={attendees} />
        </EventPropertyRow>
      )}
      {(invitation.canRespond || invitation.stored) && (
        <EventDetailsInvitationReply
          invitation={invitation}
          seriesOnly={source === "caldav" && invitation.repeats}
          busy={busy}
          onRespond={(answer) => void run(() => repository.respond(eventId, answer))}
          onWithdraw={() =>
            void run(async () => {
              await repository.withdraw(eventId);
              return repository.get(eventId);
            })
          }
        />
      )}
      {failure}
    </>
  );
}
