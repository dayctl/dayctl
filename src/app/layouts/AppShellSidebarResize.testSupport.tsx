import { screen } from "@testing-library/react";

import { AppShell } from "./AppShell";

import { useSidebarLayout } from "./useSidebarLayout";

export function Harness({ disabled = false }: { disabled?: boolean }) {
  const sidebar = useSidebarLayout();

  return (
    <AppShell sidebar={<p>Sidebar</p>} sidebarLayout={sidebar} sidebarResizeDisabled={disabled}>
      <p>Main</p>
      <output data-testid="state">{sidebar.layout.width}</output>
      <button type="button" onClick={() => sidebar.toggle()}>
        Toggle
      </button>
    </AppShell>
  );
}

export const shell = () => document.querySelector<HTMLElement>(".app-shell")!;
export const handle = () => screen.getByRole("separator", { name: "Resize sidebar" });
export const state = () =>
  `${screen.getByTestId("state").textContent}|${shell().hasAttribute("data-sidebar-resizing")}`;
export const pointer = (x: number) => ({ pointerId: 1, button: 0, isPrimary: true, clientX: x });
