import { useId } from "react";

import type { MutationScope } from "../../event.types";

export type UnavailableScopes = Partial<Record<MutationScope, string>>;

export const SCOPE_OPTIONS: readonly { scope: MutationScope; label: string }[] = [
  { scope: "occurrence", label: "This event" },
  { scope: "following", label: "This and following events" },
  { scope: "series", label: "All events" },
];

export function firstAvailableScope(unavailable: UnavailableScopes): MutationScope {
  return SCOPE_OPTIONS.find((option) => !unavailable[option.scope])?.scope ?? "series";
}

interface EventScopeOptionsProps {
  value: MutationScope;
  unavailable: UnavailableScopes;
  disabled: boolean;
  onChange: (scope: MutationScope) => void;
}

export function EventScopeOptions({
  value,
  unavailable,
  disabled,
  onChange,
}: EventScopeOptionsProps) {
  const name = useId();

  return (
    <fieldset
      className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0"
      disabled={disabled}
      data-event-scope-options
    >
      <legend className="sr-only">Apply to</legend>
      {SCOPE_OPTIONS.map(({ scope, label }) => (
        <label
          key={scope}
          className="flex min-w-0 items-start gap-2 text-sm aria-disabled:text-tertiary"
          aria-disabled={Boolean(unavailable[scope])}
        >
          <input
            type="radio"
            name={name}
            className="mt-0.5 accent-accent"
            checked={value === scope}
            disabled={Boolean(unavailable[scope])}
            onChange={() => onChange(scope)}
          />
          <span className="min-w-0">
            {label}
            {unavailable[scope] && (
              <span className="block text-xs text-secondary">{unavailable[scope]}</span>
            )}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
