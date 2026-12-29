import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

import type { CreateEventInput } from "../events/event.types";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";

import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

export const event = {
  title: "Review",
  startsAt: localDateTimeToIso("2026-12-07", "09:00"),
  endsAt: localDateTimeToIso("2026-12-07", "10:00"),
};

export const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve)));

export async function renderDay(events: CreateEventInput[] = [event]) {
  const repository = createMemoryEventRepository();

  for (const input of events) {
    await repository.create(input);
  }

  const update = vi.spyOn(repository, "update");

  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} />
    </PreferencesProvider>,
  );
  await flush();
  fireEvent.keyDown(window, { key: "d" });

  return { repository, update };
}

export const current = <T extends Element>(selector: string) =>
  document.querySelector<T & HTMLElement>(`.time-grid__body [data-pager-current] ${selector}`)!;

export function prepareTests() {
  beforeEach(() => {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 7, 12));
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (document as { elementFromPoint?: unknown }).elementFromPoint;
  });
}
