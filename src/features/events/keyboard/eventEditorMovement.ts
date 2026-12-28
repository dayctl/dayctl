import { focusEditorField, getEditorFields, getFocusedEditorField } from "./eventEditorFocus";
import { getNextEditorField } from "./eventEditorNavigation";
import type { EditorDirection } from "./eventEditorNavigation";

export function moveEditorFocus(form: HTMLFormElement, direction: EditorDirection) {
  const fields = getEditorFields(form);
  const current = getFocusedEditorField(fields);

  if (!current) {
    return;
  }

  const next = getNextEditorField(current, direction, new Set(fields.keys()));

  const control = fields.get(next);

  if (control && next !== current) {
    focusEditorField(control);
  }
}

export function leaveTimeField(form: HTMLFormElement) {
  const fields = getEditorFields(form);
  const current = getFocusedEditorField(fields);

  if (current === "startTime" || current === "endTime") {
    const control = fields.get("allDay");

    if (control) {
      focusEditorField(control);
    }
  }
}
