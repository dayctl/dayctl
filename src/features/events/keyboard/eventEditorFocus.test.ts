// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  focusEditorField,
  getEditorFields,
  getFocusedEditorField,
  isEditorPicker,
  isEditorTextControl,
  moveCaretToEnd,
} from "./eventEditorFocus";

function createForm(markup: string): HTMLFormElement {
  const form = document.createElement("form");

  form.innerHTML = markup;
  document.body.append(form);

  return form;
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(() => {
    const rects = [new DOMRect(0, 0, 100, 30)];

    return Object.assign(rects, {
      item: (index: number) => rects[index] ?? null,
    });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("eventEditorFocus", () => {
  it("finds directly marked controls", () => {
    const form = createForm(`
      <input data-editor-field="title" />
      <textarea data-editor-field="description"></textarea>
      <button data-editor-field="save">Save</button>
    `);

    expect([...getEditorFields(form).keys()]).toEqual(["title", "description", "save"]);
  });

  it("finds controls inside field wrappers", () => {
    const form = createForm(`
      <div data-editor-field="calendar">
        <button role="combobox">Personal</button>
      </div>
      <div data-editor-field="startTime">
        <input role="combobox" />
      </div>
    `);

    const fields = getEditorFields(form);

    expect(fields.get("calendar")).toBe(form.querySelector("button"));

    expect(fields.get("startTime")).toBe(form.querySelector("input"));
  });

  it("excludes disabled controls", () => {
    const form = createForm(`
      <input data-editor-field="title" />
      <button data-editor-field="calendar" disabled></button>
      <button data-editor-field="save" aria-disabled="true"></button>
    `);

    expect([...getEditorFields(form).keys()]).toEqual(["title"]);
  });

  it("excludes controls inside disabled fieldsets", () => {
    const form = createForm(`
      <fieldset disabled>
        <input data-editor-field="title" />
        <input data-editor-field="startTime" />
      </fieldset>
    `);

    expect(getEditorFields(form).size).toBe(0);
  });

  it("excludes hidden and inert fields", () => {
    const form = createForm(`
      <input data-editor-field="title" />
      <div hidden>
        <input data-editor-field="startTime" />
      </div>
      <div inert>
        <input data-editor-field="endTime" />
      </div>
      <div aria-hidden="true">
        <input data-editor-field="location" />
      </div>
    `);

    expect([...getEditorFields(form).keys()]).toEqual(["title"]);
  });

  it("identifies the focused field", () => {
    const form = createForm(`
      <input data-editor-field="title" />
      <input data-editor-field="location" />
    `);

    const fields = getEditorFields(form);
    const location = fields.get("location");

    if (!location) {
      throw new Error("Missing location field");
    }

    location.focus();

    expect(getFocusedEditorField(fields)).toBe("location");
  });

  it("returns null when focus is outside the editor", () => {
    const form = createForm(`
      <input data-editor-field="title" />
    `);

    const outside = document.createElement("button");

    document.body.append(outside);
    outside.focus();

    expect(getFocusedEditorField(getEditorFields(form))).toBeNull();
  });

  it("focuses the requested control", () => {
    const button = document.createElement("button");
    document.body.append(button);

    focusEditorField(button);

    expect(document.activeElement).toBe(button);
  });

  it("identifies text inputs and textareas", () => {
    expect(isEditorTextControl(document.createElement("input"))).toBe(true);

    expect(isEditorTextControl(document.createElement("textarea"))).toBe(true);

    expect(isEditorTextControl(document.createElement("button"))).toBe(false);
  });

  it.each(["dialog", "listbox"])("identifies a picker with aria-haspopup=%s", (popup) => {
    const input = document.createElement("input");

    input.setAttribute("aria-haspopup", popup);

    expect(isEditorPicker(input)).toBe(true);
  });

  it("moves the caret to the end of a text field", () => {
    const input = document.createElement("input");

    input.value = "Weekly meeting";
    input.setSelectionRange(0, 0);

    moveCaretToEnd(input);

    expect(input.selectionStart).toBe(input.value.length);
    expect(input.selectionEnd).toBe(input.value.length);
  });
});
