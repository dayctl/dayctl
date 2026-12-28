import type { Invitation, InvitationPerson } from "../repositories/eventRepository";

export const RESPONSE_LABELS: Readonly<Record<string, string>> = {
  accepted: "Accepted",
  tentative: "Maybe",
  declined: "Declined",
  needsAction: "No answer",
};

export function describePerson({ name, email, me }: InvitationPerson): string {
  return me ? "You" : name?.trim() || email || "Unknown person";
}

export function getInitials({ name, email }: InvitationPerson): string {
  const words = (name?.trim() || email?.split("@")[0] || "?").split(/[\s._-]+/).filter(Boolean);
  const letters = [words[0], words.length > 1 ? words[words.length - 1] : ""];

  return letters
    .map((word) => Array.from(word ?? "")[0] ?? "")
    .join("")
    .toUpperCase();
}

export function describeAttendees(attendees: Invitation["attendees"]): string {
  const count = (response: string) =>
    attendees.filter((attendee) => attendee.response === response).length;
  const accepted = count("accepted");
  const declined = count("declined");
  const answers = [accepted && `${accepted} accepted`, declined && `${declined} declined`].filter(
    Boolean,
  );

  return `${attendees.length} ${attendees.length === 1 ? "guest" : "guests"}${
    answers.length ? `, ${answers.join(", ")}` : ""
  }`;
}

export function getMeetingHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}
