import { useContext, useState } from "react";
import type { ReactNode } from "react";

import { EventEditorContext } from "../../../events/components/EventOverlay/eventEditorContext";
import { isSameSelection } from "../../utils/calendarSelection";
import { selectionFromForm } from "../../utils/calendarSelectionDraft";
import { CalendarDraftContext } from "./calendarDraftContext";

export function CalendarDraftProvider({ children }: { children: ReactNode }) {
  const editor = useContext(EventEditorContext);
  const next = editor?.mode === "create" && editor.values ? selectionFromForm(editor.values) : null;
  const [selection, setSelection] = useState(next);

  if (!isSameSelection(selection, next)) {
    setSelection(next);
  }

  return (
    <CalendarDraftContext.Provider value={selection}>{children}</CalendarDraftContext.Provider>
  );
}
