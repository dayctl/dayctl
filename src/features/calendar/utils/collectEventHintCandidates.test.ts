// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { collectEventHintCandidates } from "./collectEventHintCandidates";

function setRect(element: HTMLElement, rect: DOMRect) {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue(rect);
}

function event(parent: HTMLElement, id: string, date: string) {
  const button = document.createElement("button");
  button.dataset.gesture = "event";
  button.dataset.eventId = id;
  button.dataset.date = date;
  parent.append(button);
  setRect(button, new DOMRect(30, 30, 120, 24));
  return button;
}

describe("collectEventHintCandidates", () => {
  it("collects all-day and timed events from every active pager and deduplicates continuations", () => {
    document.body.replaceChildren();
    const root = document.createElement("div");
    const header = document.createElement("div");
    const body = document.createElement("div");
    header.dataset.pagerCurrent = "";
    body.dataset.pagerCurrent = "";
    root.append(header, body);
    document.body.append(root);
    const bounds = new DOMRect(0, 0, 500, 500);
    setRect(root, bounds);
    setRect(header, bounds);
    setRect(body, bounds);
    setRect(document.body, bounds);

    event(header, "all-day", "2026-12-08");
    event(body, "continued", "2026-12-08");
    event(body, "continued", "2026-12-09");

    expect(collectEventHintCandidates(root)).toEqual([
      { eventId: "all-day", date: "2026-12-08" },
      { eventId: "continued", date: "2026-12-08" },
    ]);
  });

  it("ignores inactive pages, disabled events, and elements clipped below readable size", () => {
    document.body.replaceChildren();
    const root = document.createElement("div");
    const active = document.createElement("div");
    const inactive = document.createElement("div");
    const clip = document.createElement("div");
    active.dataset.pagerCurrent = "";
    clip.style.overflowX = "hidden";
    clip.style.overflowY = "hidden";
    root.append(active, inactive);
    active.append(clip);
    document.body.append(root);
    const bounds = new DOMRect(0, 0, 500, 500);
    setRect(root, bounds);
    setRect(active, bounds);
    setRect(inactive, bounds);
    setRect(clip, new DOMRect(0, 0, 40, 100));
    setRect(document.body, bounds);

    const clipped = event(clip, "clipped", "2026-12-08");
    setRect(clipped, new DOMRect(30, 30, 120, 24));
    const disabled = event(active, "disabled", "2026-12-08");
    disabled.disabled = true;
    event(inactive, "inactive", "2026-12-08");

    expect(collectEventHintCandidates(root)).toEqual([]);
  });
});
