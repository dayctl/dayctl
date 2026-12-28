import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { Harness, shell, handle, state, pointer } from "./AppShellSidebarResize.testSupport";

let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
let requestFrame: ReturnType<typeof vi.fn>;

function flushFrame() {
  const pending = [...frames.values()];

  frames.clear();
  pending.forEach((callback) => callback(0));
}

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
