import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AppShell } from "./AppShell";
import { SIDEBAR_STORAGE_KEY } from "./sidebarLayout";
import { useSidebarLayout } from "./useSidebarLayout";

let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
let requestFrame: ReturnType<typeof vi.fn>;

beforeEach(() => {
  frames = new Map();
  nextFrame = 1;
  requestFrame = vi.fn((callback: FrameRequestCallback) => {
    frames.set(nextFrame, callback);

    return nextFrame++;
  });
  vi.stubGlobal("requestAnimationFrame", requestFrame);
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function flushFrame() {
  const pending = [...frames.values()];

  frames.clear();
  pending.forEach((callback) => callback(0));
}

function Harness({ disabled = false }: { disabled?: boolean }) {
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

const shell = () => document.querySelector<HTMLElement>(".app-shell")!;
const handle = () => screen.getByRole("separator", { name: "Resize sidebar" });
const state = () =>
  `${screen.getByTestId("state").textContent}|${shell().hasAttribute("data-sidebar-resizing")}`;
const pointer = (x: number) => ({ pointerId: 1, button: 0, isPrimary: true, clientX: x });

it("commits a pointer resize and syncs the separator value", () => {
  render(<Harness />);

  fireEvent.pointerDown(handle(), pointer(256));
  expect(shell().hasAttribute("data-sidebar-resizing")).toBe(true);
  expect(state()).toBe("256|true");

  fireEvent.pointerMove(handle(), pointer(300));
  flushFrame();
  expect(handle().getAttribute("aria-valuenow")).toBe("300");

  fireEvent.pointerUp(handle(), pointer(300));
  expect(shell().hasAttribute("data-sidebar-resizing")).toBe(false);
  expect(state()).toBe("300|false");
  expect(handle().getAttribute("aria-valuenow")).toBe("300");
});

it("cancels with Escape and restores the starting width", () => {
  render(<Harness />);

  fireEvent.pointerDown(handle(), pointer(256));
  fireEvent.pointerMove(handle(), pointer(320));
  fireEvent.keyDown(window, { key: "Escape" });

  expect(shell().hasAttribute("data-sidebar-resizing")).toBe(false);
  expect(shell().style.getPropertyValue("--sidebar-width")).toBe("256px");
  expect(handle().getAttribute("aria-valuenow")).toBe("256");
  expect(state()).toBe("256|false");

  fireEvent.pointerUp(handle(), pointer(320));
  expect(state()).toBe("256|false");
});

it("cancels on pointer cancel, blur and when resizing becomes disabled", () => {
  const { rerender } = render(<Harness />);

  for (const cancel of [
    () => fireEvent.pointerCancel(handle(), pointer(300)),
    () => fireEvent.blur(window),
  ]) {
    fireEvent.pointerDown(handle(), pointer(256));
    fireEvent.pointerMove(handle(), pointer(300));
    cancel();
    expect(state()).toBe("256|false");
    expect(handle().getAttribute("aria-valuenow")).toBe("256");
  }

  fireEvent.pointerDown(handle(), pointer(256));
  fireEvent.pointerMove(handle(), pointer(300));
  rerender(<Harness disabled />);
  expect(state()).toBe("256|false");
  expect(shell().hasAttribute("data-sidebar-resizing")).toBe(false);
});

it("ignores sidebar toggles while a resize is active", () => {
  render(<Harness />);

  fireEvent.pointerDown(handle(), pointer(256));
  fireEvent.click(screen.getByRole("button", { name: "Toggle" }));
  expect(screen.getByRole("complementary")).toBeTruthy();

  fireEvent.pointerUp(handle(), pointer(256));
  fireEvent.click(screen.getByRole("button", { name: "Toggle" }));
  expect(screen.getByLabelText("Sidebar").hasAttribute("inert")).toBe(true);
  expect(screen.getByLabelText("Sidebar").getAttribute("aria-hidden")).toBe("true");
});

it("removes its global listeners on unmount", () => {
  const remove = vi.spyOn(window, "removeEventListener");
  const { unmount } = render(<Harness />);

  unmount();

  expect(remove).toHaveBeenCalledWith("keydown", expect.any(Function), true);
  remove.mockRestore();
});

it("batches pointer moves into one frame and writes only changed widths", () => {
  render(<Harness />);
  const setProperty = vi.spyOn(shell().style, "setProperty");

  fireEvent.pointerDown(handle(), pointer(256));
  fireEvent.pointerMove(handle(), pointer(260));
  fireEvent.pointerMove(handle(), pointer(280));
  fireEvent.pointerMove(handle(), pointer(300));

  expect(requestFrame).toHaveBeenCalledTimes(1);
  expect(setProperty).not.toHaveBeenCalled();

  flushFrame();
  expect(setProperty).toHaveBeenCalledTimes(1);
  expect(shell().style.getPropertyValue("--sidebar-width")).toBe("300px");

  fireEvent.pointerMove(handle(), pointer(300));
  expect(requestFrame).toHaveBeenCalledTimes(1);
  expect(state()).toBe("256|true");
});

it("commits the final pointer position when pointerup precedes the frame", () => {
  render(<Harness />);

  fireEvent.pointerDown(handle(), pointer(256));
  fireEvent.pointerMove(handle(), pointer(270));
  fireEvent.pointerUp(handle(), pointer(310));

  expect(frames.size).toBe(0);
  expect(state()).toBe("310|false");
  expect(shell().style.getPropertyValue("--sidebar-width")).toBe("310px");
});

it("does not persist an unchanged width or write after cancellation", () => {
  render(<Harness />);

  fireEvent.pointerDown(handle(), pointer(256));
  fireEvent.pointerMove(handle(), pointer(300));
  fireEvent.keyDown(window, { key: "Escape" });
  flushFrame();

  expect(shell().style.getPropertyValue("--sidebar-width")).toBe("256px");
  expect((JSON.parse(localStorage.getItem(SIDEBAR_STORAGE_KEY)!) as { width: number }).width).toBe(
    256,
  );

  fireEvent.pointerDown(handle(), pointer(256));
  fireEvent.pointerUp(handle(), pointer(256));
  expect(state()).toBe("256|false");
});

it("ignores unrelated pointers and clamps to the width limits", () => {
  render(<Harness />);

  fireEvent.pointerDown(handle(), pointer(256));
  fireEvent.pointerMove(handle(), { ...pointer(300), pointerId: 2 });
  fireEvent.pointerUp(handle(), { ...pointer(300), pointerId: 2 });
  expect(state()).toBe("256|true");

  fireEvent.pointerUp(handle(), pointer(900));
  expect(state()).toBe("380|false");
});

it("does not write a pending frame after unmount and supports consecutive sessions", () => {
  const { unmount } = render(<Harness />);

  fireEvent.pointerDown(handle(), pointer(256));
  fireEvent.pointerUp(handle(), pointer(290));
  fireEvent.pointerDown(handle(), pointer(290));
  fireEvent.pointerMove(handle(), pointer(320));
  fireEvent.pointerUp(handle(), pointer(320));
  expect(state()).toBe("320|false");

  fireEvent.pointerDown(handle(), pointer(320));
  fireEvent.pointerMove(handle(), pointer(200));
  unmount();
  expect(frames.size).toBe(0);
});

it("keeps keyboard resizing, Home, End and double click reset", () => {
  render(<Harness />);

  fireEvent.keyDown(handle(), { key: "ArrowRight" });
  expect(state()).toBe("272|false");
  fireEvent.keyDown(handle(), { key: "End" });
  expect(state()).toBe("380|false");
  fireEvent.keyDown(handle(), { key: "Home" });
  expect(state()).toBe("200|false");
  fireEvent.doubleClick(handle());
  expect(state()).toBe("256|false");
});

it("keeps Escape away from later window listeners while a drag is active", () => {
  const later = vi.fn();

  window.addEventListener("keydown", later);
  render(<Harness />);

  fireEvent.keyDown(window, { key: "Escape" });
  expect(later).toHaveBeenCalledTimes(1);

  fireEvent.pointerDown(handle(), pointer(256));
  fireEvent.keyDown(window, { key: "Escape" });
  expect(later).toHaveBeenCalledTimes(1);

  window.removeEventListener("keydown", later);
});

it("ignores separator keys and sidebar toggling during a pointer drag", () => {
  render(<Harness />);

  fireEvent.pointerDown(handle(), pointer(256));
  fireEvent.keyDown(handle(), { key: "End" });
  fireEvent.click(screen.getByRole("button", { name: "Toggle" }));
  fireEvent.pointerUp(handle(), pointer(256));

  expect(state()).toBe("256|false");
  expect(screen.getByText("Sidebar")).toBeTruthy();
});
