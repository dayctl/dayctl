import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
const delay = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 500)));
const preview = () => document.querySelector("[data-event-hover-preview]");

async function setup(viewKey = "w"): Promise<HTMLElement> {
  const calendarRepository = createMemoryCalendarRepository();
  const repository = createMemoryEventRepository();
  vi.spyOn(repository, "listRange").mockResolvedValue({
    events: [
      {
        id: "a",
        calendarId: (await calendarRepository.list())[0].id,
        title: "Review",
        startsAt: localDateTimeToIso("2026-12-08", "09:00"),
        endsAt: localDateTimeToIso("2026-12-08", "10:00"),
      },
    ],
    failures: [],
  });
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} calendarRepository={calendarRepository} />
    </PreferencesProvider>,
  );
  await flush();
  fireEvent.keyDown(window, { key: viewKey });
  await flush();

  return document.querySelector<HTMLElement>('[data-pager-current] [data-event-id="a"]')!;
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 7, 12));
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
    new DOMRect(),
  ] as unknown as DOMRectList);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the event preview in the week view", () => {
  it("opens on keyboard focus, keeps the focus and closes on Escape", async () => {
    const chip = await setup();

    act(() => chip.focus());
    await delay();

    expect(preview()?.textContent).toContain("Review");
    expect(document.activeElement).toBe(chip);

    fireEvent.keyDown(chip, { key: "Escape" });
    expect(preview()).toBeNull();
  });

  it("closes when the event is opened", async () => {
    const chip = await setup();
    act(() => chip.focus());
    await delay();

    fireEvent.pointerDown(chip);
    fireEvent.click(chip);

    expect(preview()).toBeNull();
  });
});
