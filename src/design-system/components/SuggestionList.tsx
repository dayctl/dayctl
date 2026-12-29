import type { ReactNode } from "react";

import "./SuggestionList.css";

export interface Suggestion {
  id: string;
  label: string;
  detail?: string;
  icon?: ReactNode;
}

interface SuggestionListProps {
  id: string;
  label: string;
  items: readonly Suggestion[];
  active: number;
  onHover: (index: number) => void;
  onPick: (index: number) => void;
}

export function getSuggestionId(listId: string, index: number): string {
  return `${listId}-${index}`;
}

export function SuggestionList({ id, label, items, active, onHover, onPick }: SuggestionListProps) {
  return (
    <ul id={id} role="listbox" aria-label={label} className="ds-popover ds-suggestions">
      {items.map((item, index) => (
        <li
          key={item.id}
          id={getSuggestionId(id, index)}
          role="option"
          aria-selected={index === active}
          data-highlighted={index === active || undefined}
          className="ds-menu-item"
          onPointerDown={(event) => event.preventDefault()}
          onPointerMove={() => onHover(index)}
          onClick={() => onPick(index)}
        >
          {item.icon}
          <span className="ds-suggestions__label">{item.label}</span>
          {item.detail && <span className="ds-suggestions__detail">{item.detail}</span>}
        </li>
      ))}
    </ul>
  );
}
