import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import type { CreateEventInput } from "../events/event.types";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

export const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve)));
export const scrollIntoView = vi.fn();

export async function renderView(key: "w" | "m", events: CreateEventInput[] = []) {
  const repository = createMemoryEventRepository();

  for (const input of events) {
    await repository.create(input);
  }

  const create = vi.spyOn(repository, "create");
  const update = vi.spyOn(repository, "update");

  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} />
    </PreferencesProvider>,
  );
  await flush();
  fireEvent.keyDown(window, { key });

  return { repository, create, update };
}

export const body = ".time-grid__body [data-pager-current]";
export const column = (date: string) =>
  document.querySelector<HTMLElement>(`${body} [data-gesture="slot"][data-date="${date}"]`)!;

export const mouse = (y: number, x = 0) => ({
  pointerType: "mouse",
  pointerId: 1,
  button: 0,
  clientX: x,
  clientY: y,
});

export function mockGeometry() {
  for (const element of document.querySelectorAll<HTMLElement>(`${body} [data-gesture="slot"]`)) {
    element.getBoundingClientRect = () => ({ top: 0, height: 1440 }) as DOMRect;
  }
}

export function drag(
  from: HTMLElement,
  y: number,
  to: HTMLElement | null,
  toY: number,
  release = true,
) {
  document.elementFromPoint = () => to;
  fireEvent.pointerDown(from, mouse(y));
  fireEvent.pointerMove(from, mouse(toY, 100));

  if (release) {
    fireEvent.pointerUp(from, mouse(toY, 100));
  }
}

export async function submit(title: string) {
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: title } });
  fireEvent.click(screen.getByRole("button", { name: "Create event" }));
  await flush();
}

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
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  afterEach(async () => {
    cleanup();
    await flush();
    scrollIntoView.mockClear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (document as { elementFromPoint?: unknown }).elementFromPoint;
  });
}
