// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { findEventAnchor, measureEventAnchor } from "./eventAnchor";
import { createEventDraft } from "./eventForm";

const draft = createEventDraft(new Date(2026, 11, 7));

function render(markup: string) {
  document.body.innerHTML = markup;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("findEventAnchor for a new event", () => {
  const markup = `
    <div data-pager-current>
      <div data-date="2026-12-07"></div>
      <div id="first" data-event-draft data-date="2026-12-07"></div>
      <div id="last" data-event-draft data-date="2026-12-09"></div>
    </div>
    <div inert aria-hidden="true">
      <div id="neighbour" data-event-draft data-date="2026-12-14"></div>
    </div>`;

  it("prefers the segment under the release position", () => {
    render(markup);

    expect(findEventAnchor({ mode: "create", draft, anchorDate: "2026-12-09" })?.id).toBe("last");
  });

  it("falls back to the earliest visible segment, never an inert page", () => {
    render(markup);

    expect(findEventAnchor({ mode: "create", draft })?.id).toBe("first");
    expect(findEventAnchor({ mode: "create", draft, anchorDate: "2026-12-14" })?.id).toBe("first");
  });

  it("falls back to the draft's start day, then to nothing", () => {
    render('<div data-pager-current><div id="day" data-date="2026-12-07"></div></div>');
    expect(findEventAnchor({ mode: "create", draft })?.id).toBe("day");

    render('<div inert><div data-event-draft data-date="2026-12-07"></div></div>');
    expect(findEventAnchor({ mode: "create", draft })).toBeNull();
  });
});

describe("measureEventAnchor", () => {
  it("uses the pointer release position for drag-created events", () => {
    const rect = measureEventAnchor({
      mode: "create",
      draft,
      anchorDate: "2026-12-09",
      anchorPoint: { x: 240, y: 180 },
    });

    expect(rect.x).toBe(240);
    expect(rect.y).toBe(180);
    expect(rect.width).toBe(0);
    expect(rect.height).toBe(0);
  });

  it("clamps the pointer anchor to the viewport", () => {
    const rect = measureEventAnchor({
      mode: "create",
      draft,
      anchorPoint: {
        x: window.innerWidth + 100,
        y: -100,
      },
    });

    expect(rect.x).toBe(window.innerWidth);
    expect(rect.y).toBe(0);
  });

  it("preserves the element anchor used for focus restoration", () => {
    render(`
      <div data-pager-current>
        <div
          id="release-segment"
          data-event-draft
          data-date="2026-12-09"
        ></div>
      </div>
    `);

    expect(
      findEventAnchor({
        mode: "create",
        draft,
        anchorDate: "2026-12-09",
        anchorPoint: { x: 240, y: 180 },
      })?.id,
    ).toBe("release-segment");
  });
});
