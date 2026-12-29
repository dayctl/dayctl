import { useId, useState } from "react";

import { Input, SuggestionList } from "../components";
import { ComponentShowcaseSection } from "./ComponentShowcaseSection";

const SUGGESTIONS = [
  { id: "home", label: "home", detail: "4" },
  { id: "work", label: "work", detail: "12" },
  { id: "new", label: "Create reading" },
];

export function ComponentShowcaseInputs() {
  const invalidId = useId();
  const listId = useId();
  const [active, setActive] = useState(0);

  return (
    <ComponentShowcaseSection title="Inputs">
      <label className="grid gap-1.5 text-xs text-secondary">
        Search
        <Input type="search" placeholder="Search events" />
      </label>

      <label className="grid gap-1.5 text-xs text-secondary">
        Disabled
        <Input disabled placeholder="Not editable" />
      </label>

      <div className="grid gap-1.5 text-xs text-secondary">
        <label htmlFor={invalidId}>Invalid</label>

        <Input
          id={invalidId}
          aria-invalid="true"
          aria-describedby={`${invalidId}-error`}
          value="Review this value"
          readOnly
        />

        <span id={`${invalidId}-error`} className="text-danger">
          Choose a valid value.
        </span>
      </div>

      <label className="grid gap-1.5 text-xs text-secondary">
        Notes
        <textarea
          className="ds-field min-h-20 resize-y px-3 py-2 text-sm placeholder:text-tertiary"
          data-field-variant="inline"
          placeholder="Add notes"
        />
      </label>

      <div className="relative min-h-28">
        <SuggestionList
          id={listId}
          label="Suggestions"
          items={SUGGESTIONS}
          active={active}
          onHover={setActive}
          onPick={setActive}
        />
      </div>
    </ComponentShowcaseSection>
  );
}
