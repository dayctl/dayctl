import { useLayoutEffect } from "react";
import type { RefObject } from "react";
import { flushSync } from "react-dom";

import { useStableCallback } from "../../shared/useStableCallback";

const PANEL = "[data-keyboard-region]";
const REGION = "[data-region]";
const ITEM = "[data-region-item]";
const HEADING = ".sidebar-section__toggle";
const COLLAPSED = `${HEADING}[aria-expanded="false"]`;
const CURRENT_ROW = '[role="row"][tabindex="0"]';
const GRID = "[data-region-grid]";
export const HIDDEN = "[inert], [hidden], [aria-hidden='true']";

type RegionHandler = (command: string, item: HTMLElement) => boolean;

type Motion = "next" | "previous" | "first" | "last" | "in" | "out";

const MOTIONS: Readonly<Record<string, Motion>> = {
  "tasks.next": "next",
  "tasks.previous": "previous",
  "tasks.first": "first",
  "tasks.last": "last",
  "tasks.expand": "in",
  "tasks.collapse": "out",
  "calendar.nextSlot": "next",
  "calendar.previousSlot": "previous",
  "calendar.firstSlot": "first",
  "calendar.lastSlot": "last",
  "calendar.nextDay": "in",
  "calendar.previousDay": "out",
};
const ARROWS: Readonly<Record<string, string>> = {
  ArrowDown: "tasks.next",
  ArrowUp: "tasks.previous",
  ArrowRight: "tasks.expand",
  ArrowLeft: "tasks.collapse",
  Home: "tasks.first",
  End: "tasks.last",
};
const GRID_KEYS: Partial<Record<Motion, string>> = {
  next: "ArrowDown",
  previous: "ArrowUp",
  in: "ArrowRight",
  out: "ArrowLeft",
};
const SELECTION_COMMAND =
  /^(task\.(?!create$|undo$|capture$)|event\.(open|edit|delete|copy|duplicate|move|next|previous)$|selection\.|tasks\.(visual|extend|selectAll))/;

const HANDLED = "[data-region-handler]";

const handlers = new WeakMap<Element, RegionHandler>();

export function useRegionHandler(
  ref: RefObject<HTMLElement | null>,
  onCommand: RegionHandler,
  mounted = true,
) {
  const handler = useStableCallback(onCommand);

  useLayoutEffect(() => {
    if (ref.current) handlers.set(ref.current, handler);
  }, [ref, handler, mounted]);
}

function isShown(element: HTMLElement): boolean {
  return !element.closest(HIDDEN);
}

export function getRegionItem(target: EventTarget | null): HTMLElement | null {
  const item =
    target instanceof Element ? target.closest<HTMLElement>(`${ITEM}, ${HEADING}`) : null;

  return item && isShown(item) ? item : null;
}

export function getArrowCommand(token: string, item: HTMLElement): string | undefined {
  return item.closest(GRID) ? undefined : ARROWS[token];
}

export function focusMain() {
  const main = document.getElementById("main-content");
  const row = [...(main?.querySelectorAll<HTMLElement>(CURRENT_ROW) ?? [])].find(isShown);
  (row ?? main)?.focus({ preventScroll: true });
}

function focusItem(item: HTMLElement | undefined) {
  item?.focus({ preventScroll: true });
  item?.scrollIntoView?.({ block: "nearest" });
}

function getItems(root: Element): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(`${ITEM}, ${COLLAPSED}`)].filter(isShown);
}

function getEntry(region: Element): HTMLElement | undefined {
  const items = getItems(region);

  return (
    items.find((item) => item.matches('[aria-current="page"], [aria-pressed="true"]')) ??
    items.find((item) => item.tabIndex === 0) ??
    items[0] ??
    region.querySelector<HTMLElement>(HEADING) ??
    undefined
  );
}

export function activateRegionItem(item: HTMLElement) {
  const control = item.querySelector<HTMLElement>("textarea, input, button, [role='combobox']");
  control?.focus();
  if (control?.matches("button")) control.click();
}

export function moveRegionFocus(item: HTMLElement) {
  const items = getItems(item.closest(REGION) ?? item);
  const at = items.indexOf(item);
  focusItem(items[at + 1] ?? items[at - 1]);
}

export function focusRegion(id: string): boolean {
  const region = [...document.querySelectorAll<HTMLElement>(`[data-region="${id}"]`)].find(isShown);
  if (!region) return false;

  const heading = region.querySelector<HTMLElement>(COLLAPSED);
  if (heading) flushSync(() => heading.click());
  focusItem(getEntry(region));

  return true;
}

export function focusSidebar(): boolean {
  const current = [
    ...document.querySelectorAll<HTMLElement>(`#app-sidebar ${ITEM}[aria-current="page"]`),
  ].find(isShown);
  const region = current?.closest<HTMLElement>(REGION)?.dataset.region;

  return region !== undefined && focusRegion(region);
}

function fold(item: HTMLElement, open: boolean): boolean {
  const heading = item.matches(HEADING)
    ? item
    : item.closest(REGION)?.querySelector<HTMLElement>(HEADING);
  if (!heading || (heading.getAttribute("aria-expanded") === "true") === open) return false;

  heading.click();
  heading.focus({ preventScroll: true });

  return true;
}

export function runRegionCommand(command: string, count = 1, target: EventTarget | null): boolean {
  const item = getRegionItem(target);
  const panel = item?.closest(PANEL);
  if (!item || !panel) return false;

  if (command === "event.escape") {
    focusMain();
    return true;
  }

  const motion = MOTIONS[command];
  const key = motion && item.closest(GRID) ? GRID_KEYS[motion] : undefined;
  if (key) {
    for (let step = 0; step < count; step += 1) {
      const from = getRegionItem(document.activeElement) ?? item;
      from.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    }
    return true;
  }

  const inSidebar = panel.id === "app-sidebar";
  if (!motion) {
    const owner = item.closest(HANDLED);
    const handled = owner && handlers.get(owner)?.(command, item);
    return handled || (inSidebar && SELECTION_COMMAND.test(command));
  }

  const items = getItems(panel);
  const at = items.indexOf(item);

  if (motion === "in") {
    if (inSidebar && !(item.matches(HEADING) && fold(item, true))) focusMain();
  } else if (motion === "out") {
    if (!inSidebar) focusMain();
    else fold(item, false);
  } else {
    const position = {
      next: at < 0 ? 0 : at + count,
      previous: at - count,
      first: 0,
      last: items.length - 1,
    }[motion];
    focusItem(items[Math.min(Math.max(position, 0), items.length - 1)]);
  }

  return true;
}
