import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect } from "vitest";
import { SIDEBAR_STORAGE_KEY } from "../../app/layouts/sidebarLayout";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";
import type { Preferences } from "../../app/preferences/preferenceDefaults";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";

export const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve)));

export function store(patch: Partial<Preferences>) {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1, ...patch }));
}

export const stored = () =>
  JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? "{}") as Partial<Preferences>;

export const sidebarLayout = () =>
  JSON.parse(localStorage.getItem(SIDEBAR_STORAGE_KEY) ?? "{}") as {
    width?: number;
    collapsed?: boolean;
  };

export async function setup() {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );
  await flush();
}

export function press(
  key: string,
  init: KeyboardEventInit = {},
  target: Element | Window = window,
) {
  fireEvent.keyDown(target, {
    key,
    shiftKey: key.length === 1 && key !== key.toLowerCase(),
    ...init,
  });
}

export async function choose(label: string, option: string) {
  fireEvent.keyDown(screen.getByRole("combobox", { name: label }), { key: "Enter" });
  fireEvent.keyDown(await screen.findByRole("option", { name: option }), { key: "Enter" });
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
}

export const section = (name: string) =>
  fireEvent.click(
    within(screen.getByRole("navigation", { name: "Settings sections" })).getByRole("button", {
      name,
    }),
  );
export const shell = () => document.querySelector<HTMLElement>(".app-shell")!;
export const nav = () => screen.getByRole("navigation", { name: "Sidebar navigation" });
export const status = () => screen.getByRole("button", { name: "Vim keyboard mode" }).textContent;
