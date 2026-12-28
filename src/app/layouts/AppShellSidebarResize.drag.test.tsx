import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SIDEBAR_STORAGE_KEY } from "./sidebarLayout";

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
