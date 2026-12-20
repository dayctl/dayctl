import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { NavigationIndicator } from "./NavigationIndicator";

let resize: ResizeObserverCallback | undefined;

class TestResizeObserver {
  constructor(callback: ResizeObserverCallback) {
    resize = callback;
  }

  observe() {}
  disconnect() {}
  unobserve() {}
}

afterEach(() => {
  cleanup();
  resize = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("keeps the first position still and retargets the mounted indicator on selection", () => {
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.parentElement;
  });
  vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return Number(this.dataset.position);
  });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(80);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(28);

  const view = render(
    <nav>
      <NavigationIndicator active="one" />
      <button data-navigation-id="one" data-position="0" />
      <button data-navigation-id="two" data-position="88" />
    </nav>,
  );
  const indicator = view.container.querySelector<HTMLElement>(".ds-navigation-indicator")!;

  expect(indicator.dataset.animate).toBe("false");
  expect(indicator.style.translate).toBe("0px");

  view.rerender(
    <nav>
      <NavigationIndicator active="two" />
      <button data-navigation-id="one" data-position="0" />
      <button data-navigation-id="two" data-position="88" />
    </nav>,
  );

  expect(indicator.dataset.animate).toBe("true");
  expect(indicator.style.translate).toBe("88px");
  resize?.([], {} as ResizeObserver);
  expect(indicator.style.translate).toBe("88px");
});
