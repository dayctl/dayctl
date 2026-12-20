import { isMotionEnabled } from "../motion";
import { applicationOperationLock } from "../applicationOperationLock";
import { createDragOverlay } from "./dragOverlay";
import type { PointerPosition } from "./dragOverlay";
import { autoscrollStep, sortableShifts, sortableTarget } from "./sortableGeometry";

const STRIPPED = ["id", "name", "for", "aria-controls", "aria-labelledby", "data-sortable-id"];

function createPreview(source: HTMLElement) {
  const preview = source.cloneNode(true) as HTMLElement;

  for (const node of [preview, ...preview.querySelectorAll("*")]) {
    STRIPPED.forEach((attribute) => node.removeAttribute(attribute));
  }

  preview.classList.add("ds-sortable-overlay");

  return preview;
}

function copyScroll(from: HTMLElement, to: HTMLElement) {
  const copies = to.querySelectorAll("*");

  from.querySelectorAll("*").forEach((node, index) => {
    if (node.scrollTop) copies[index].scrollTop = node.scrollTop;
  });
}

export interface SortableSession {
  move: (position: PointerPosition) => void;
  drop: () => void;
  cancel: () => void;
  dispose: () => void;
}

interface SortableSessionOptions {
  container: HTMLElement;
  source: HTMLElement;
  origin: PointerPosition;
  position: PointerPosition;
  commit: (id: string, index: number) => void;
  end: () => void;
}

export function startSortableSession({
  container,
  source,
  origin,
  position,
  commit,
  end,
}: SortableSessionOptions): SortableSession {
  const items = [...container.querySelectorAll<HTMLElement>(":scope > [data-sortable-id]")];
  const from = items.indexOf(source);
  const bounds = container.getBoundingClientRect();
  const slots = items.map((item) => {
    const rect = item.getBoundingClientRect();
    return { top: rect.top - bounds.top + container.scrollTop, height: rect.height };
  });
  const left = source.getBoundingClientRect().left;
  const release = applicationOperationLock.begin();
  const placeholder = document.createElement("div");
  const preview = createPreview(source);
  const overlay = createDragOverlay({ source, origin, position, element: preview });
  let pointer = position;
  let target = from;
  let shift = 0;
  let frame = 0;

  copyScroll(source, preview);
  placeholder.className = "ds-sortable-placeholder";
  placeholder.setAttribute("aria-hidden", "true");
  placeholder.style.top = `${slots[from].top}px`;
  placeholder.style.height = `${slots[from].height}px`;
  container.append(placeholder);
  container.dataset.sorting = "true";
  source.dataset.sortableSource = "true";

  function update() {
    const next = sortableTarget(slots, from, pointer.y - bounds.top + container.scrollTop);
    if (next === target) return;
    target = next;
    const shifts = sortableShifts(slots, from, target);
    shift = shifts.source;
    items.forEach((item, index) => {
      if (item !== source) item.style.translate = `0 ${shifts.items[index]}px`;
    });
    placeholder.style.translate = `0 ${shift}px`;
  }

  function scroll() {
    const step = autoscrollStep(pointer.y, bounds.top, bounds.bottom);
    if (step) {
      container.scrollTop += step;
      update();
    }
    frame = requestAnimationFrame(scroll);
  }

  frame = requestAnimationFrame(scroll);
  update();

  function clear() {
    placeholder.remove();
    delete container.dataset.sorting;
    delete container.dataset.sortSettling;
    delete source.dataset.sortableSource;
    items.forEach((item) => item.style.removeProperty("translate"));
  }

  function finish(outcome: "drop" | "cancel") {
    cancelAnimationFrame(frame);
    const moved = outcome === "drop" && target !== from;

    if (!moved) {
      items.forEach((item) => item.style.removeProperty("translate"));
      placeholder.style.removeProperty("translate");
    }

    overlay.finish(
      outcome,
      {
        x: left,
        y: bounds.top + slots[from].top + (moved ? shift : 0) - container.scrollTop,
      },
      () => {
        if (isMotionEnabled()) container.dataset.sortSettling = "true";
        items.forEach((item) => item.style.removeProperty("translate"));
        if (moved) commit(source.dataset.sortableId ?? "", target);
        void container.offsetHeight;
        clear();
        release?.();
        end();
      },
    );
  }

  return {
    move(next) {
      pointer = next;
      overlay.move(next);
      update();
    },
    drop: () => finish("drop"),
    cancel: () => finish("cancel"),
    dispose() {
      cancelAnimationFrame(frame);
      overlay.dispose();
      clear();
      release?.();
      end();
    },
  };
}
