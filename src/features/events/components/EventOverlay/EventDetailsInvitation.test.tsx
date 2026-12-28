import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { CalendarEvent } from "../../event.types";
import type { Invitation, InvitationRepository } from "../../repositories/eventRepository";
import { EventDetailsInvitation } from "./EventDetailsInvitation";

afterEach(cleanup);

const event: CalendarEvent = {
  id: "event/20270104T090000",
  title: "Planning",
  startsAt: "2027-01-04T09:00:00.000Z",
  endsAt: "2027-01-04T10:00:00.000Z",
  occurrence: { seriesId: "event", originalStart: "20270104T090000", revision: "" },
} as CalendarEvent;
const invitation: Invitation = {
  organizer: { name: "Ada", email: "ada@example.com", me: false },
  attendees: [
    { name: null, email: "me@example.com", me: true, response: "needsAction", optional: false },
    { name: "Bo", email: "bo@example.com", me: false, response: "accepted", optional: true },
  ],
  meetingUrl: "https://meet.example.com/abc",
  response: "needsAction",
  stored: null,
  canRespond: true,
  notificationOptional: true,
  repeats: true,
};

function setup(changes: Partial<Invitation> = {}, source: "google" | "caldav" = "google") {
  const loaded = { ...invitation, ...changes };
  const repository = {
    get: vi.fn<InvitationRepository["get"]>().mockResolvedValue(loaded),
    respond: vi.fn<InvitationRepository["respond"]>().mockResolvedValue({
      ...loaded,
      stored: { response: "accepted", status: "pending" },
    }),
    withdraw: vi.fn<InvitationRepository["withdraw"]>().mockResolvedValue(undefined),
    openMeeting: vi.fn<InvitationRepository["openMeeting"]>().mockResolvedValue(undefined),
  };
  render(<EventDetailsInvitation event={event} source={source} repository={repository} />);
  return repository;
}

it("answers one event with the chosen notification and can undo it", async () => {
  const repository = setup();

  expect(await screen.findByText("Invited by Ada")).toBeTruthy();
  expect(screen.getByText("2 guests, 1 accepted")).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox", { name: "Email the organizer" }));
  fireEvent.click(screen.getByRole("button", { name: "Accept" }));

  expect((await screen.findByRole("status")).textContent).toContain("waiting to be sent");
  expect(repository.respond).toHaveBeenCalledWith("event", {
    response: "accepted",
    notify: false,
    wholeSeries: false,
  });
  expect(screen.getByRole("button", { name: "Accept" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() => expect(repository.withdraw).toHaveBeenCalledWith("event"));
});

it("says when a server only answers for the whole series and always notifies", async () => {
  const repository = setup({ notificationOptional: false }, "caldav");

  fireEvent.click(await screen.findByRole("button", { name: "Decline" }));
  expect(screen.getByText(/applies to the whole series.*tells the organizer/)).toBeTruthy();
  expect(screen.queryByRole("checkbox")).toBeNull();
  await waitFor(() =>
    expect(repository.respond).toHaveBeenCalledWith("event", {
      response: "declined",
      notify: true,
      wholeSeries: true,
    }),
  );
});

it("explains an answer that was held back because the event changed", async () => {
  setup({ stored: { response: "accepted", status: "outdated" } });

  expect((await screen.findByRole("status")).textContent).toContain("nothing was sent");
  expect(screen.getByRole("button", { name: "Accept" }).getAttribute("aria-pressed")).toBe("false");
});

it("shows guests without answers when replies are not possible", async () => {
  const repository = setup({ canRespond: false });

  await screen.findByText("Invited by Ada");
  expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Join meeting" }));
  expect(repository.openMeeting).toHaveBeenCalledWith("event");
});
