import { useContext, useLayoutEffect, useRef } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { isPrimaryActionChord } from "../../../../design-system/components";
import { CommandLine } from "../../../../app/commands/commandLine/CommandLine";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { useEventEditorKeyboard } from "../../keyboard/useEventEditorKeyboard";
import { EVENT_EDITOR_COMMAND_LINE } from "../../keyboard/eventEditorCommandLine";
import { useEventEditorCommands } from "../../keyboard/useEventEditorCommands";
import { eventEditorLabel } from "./eventOverlayLabels";
import { EventEditorContext } from "./eventEditorContext";
import { EventEditorFields } from "./EventEditorFields";
import { EventEditorFooter } from "./EventEditorFooter";
import { EventEditorScope } from "./EventEditorScope";
import type { EventEditorKeyboardContext } from "../../eventOverlay.types";
import type { useEventEditor } from "../../hooks/useEventEditor";

interface EventEditorProps {
  keyboard: EventEditorKeyboardContext;
  onCancel: () => void;
}

export function EventEditor({ keyboard, onCancel }: EventEditorProps) {
  const editor = useContext(EventEditorContext);

  return editor ? (
    <EventEditorForm editor={editor} keyboard={keyboard} onCancel={onCancel} />
  ) : null;
}

interface EventEditorFormProps extends EventEditorProps {
  editor: ReturnType<typeof useEventEditor>;
}

function EventEditorForm({ editor, keyboard, onCancel }: EventEditorFormProps) {
  const titleRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const initializedRef = useRef(false);

  const mode = editor.mode;
  const ready = Boolean(editor.values);
  const { vimEnabled } = usePreferences().preferences;

  useLayoutEffect(() => {
    if (!ready || initializedRef.current) return;

    initializedRef.current = true;
    titleRef.current?.focus({ preventScroll: true });
    if (mode === "edit") titleRef.current?.select();
  }, [mode, ready]);

  const commands = useEventEditorCommands({
    editor,
    keyboard,
    formRef,
    onCancel,
    vimEnabled,
  });

  function toggleAllDay() {
    if (!editor.values || editor.saving || editor.seriesSaved || editor.occurrence) return;

    if (!editor.values.allDay) {
      const timeInputs = formRef.current?.querySelectorAll<HTMLInputElement>(
        '[data-editor-field="startTime"] input, [data-editor-field="endTime"] input',
      );

      for (const input of timeInputs ?? []) {
        if (!input.checkValidity()) {
          input.reportValidity();
          return;
        }
      }
    }

    editor.updateField("allDay", !editor.values.allDay);
  }

  const editorKeyboard = useEventEditorKeyboard({
    keyboard,
    enabled: vimEnabled,
    disabled: Boolean(editor?.saving),
    onToggleAllDay: toggleAllDay,
    onOpenCommandLine: commands.open,
  });

  if (!editor.values) {
    return null;
  }

  const { values, saving, submit } = editor;
  const choosingScope = editor.scopeChoice !== null;
  const titleMissing = editor.titleRequired && !values.title.trim();
  const canSubmit = !titleMissing && !saving && !editor.seriesSaved && !choosingScope;
  const inputLocked = vimEnabled && keyboard.mode !== "insert";

  function handleSubmitShortcut(event: KeyboardEvent<HTMLFormElement>): boolean {
    if (
      event.defaultPrevented ||
      !isPrimaryActionChord({ ...event, isComposing: event.nativeEvent.isComposing })
    ) {
      return false;
    }

    const form = event.currentTarget;
    const target = event.target;

    if (
      !(target instanceof HTMLElement) ||
      !form.contains(target) ||
      target.closest('[aria-expanded="true"]') ||
      form.querySelector('[aria-expanded="true"]') ||
      keyboard.mode === "command"
    ) {
      return false;
    }

    event.preventDefault();
    event.stopPropagation();

    if (!saving && !event.repeat) {
      form.requestSubmit();
    }

    return true;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (saving || choosingScope || !event.currentTarget.reportValidity()) {
      return;
    }

    if (titleMissing) {
      titleRef.current?.focus();
      return;
    }

    if (editor.occurrence) editor.askScope("close");
    else void submit();
  }

  return (
    <form
      ref={formRef}
      className="flex min-h-0 min-w-0 flex-col"
      aria-label={eventEditorLabel(editor.mode)}
      data-keyboard-ignore
      data-keyboard-context="event-editor"
      data-keyboard-mode={keyboard.mode}
      onSubmit={handleSubmit}
      onKeyDown={(event) => {
        if (handleSubmitShortcut(event)) {
          keyboard.sequence.reset();
          return;
        }

        editorKeyboard.handleKeyDown(event);
      }}
    >
      <div className="min-h-0 overflow-y-auto overscroll-contain px-3 pt-3">
        <EventEditorFields
          values={values}
          titleRef={titleRef}
          titleRequired={editor.titleRequired}
          error={editor.error}
          errorField={editor.errorField}
          disabled={saving || editor.seriesSaved || choosingScope}
          occurrence={editor.occurrence !== null}
          inputLocked={inputLocked}
          calendars={editor.calendars}
          calendarDisabled={
            mode === "edit" &&
            (editor.repeats ||
              editor.calendars.find((item) => item.id === editor.originCalendarId)?.source !==
                "local")
          }
          localCalendarsOnly={mode === "edit"}
          repeatCalendars={editor.repeatAvailable ? editor.calendars : undefined}
          repeatNote={editor.repeatNote}
          onChange={editor.updateField}
          onToggleAllDay={toggleAllDay}
          onStartChange={editor.updateStart}
          showVimHints={vimEnabled && keyboard.mode === "normal"}
        />
      </div>

      {keyboard.mode === "command" && vimEnabled ? (
        <div className="shrink-0 border-t border-border px-3 py-2">
          <CommandLine
            definition={EVENT_EDITOR_COMMAND_LINE}
            className="command-line--editor"
            onExecute={(command) => void commands.execute(command)}
            onCancel={commands.cancel}
          />
        </div>
      ) : choosingScope ? (
        <EventEditorScope
          unavailable={editor.unavailableScopes}
          orphaned={editor.orphaned}
          saving={saving}
          onConfirm={(scope) => void editor.saveOccurrence(scope)}
          onBack={editor.cancelScope}
          onScopeChange={editor.discardConfirmation}
        />
      ) : (
        <EventEditorFooter
          mode={editor.seriesSaved ? "series" : editor.mode}
          saving={saving}
          canSubmit={canSubmit}
          escapeCloses={!vimEnabled || (keyboard.mode === "normal" && !keyboard.sequence.pending)}
          onCancel={onCancel}
        />
      )}

      {commands.feedback && (
        <p className="m-0 px-3 pb-2 text-xs text-secondary" role="status" aria-live="polite">
          {commands.feedback}
        </p>
      )}
    </form>
  );
}
