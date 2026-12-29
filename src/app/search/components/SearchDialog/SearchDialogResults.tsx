import type { SearchResult } from "./searchDialog.types";
import { getSearchResultGroup, getSearchResultKey } from "./searchDialog.types";
import { SearchResultRow } from "./SearchResultRow";

interface SearchDialogResultsProps {
  id: string;
  results: readonly SearchResult[];
  activeKey: string | null;
  onActivate: (key: string) => void;
  onSelect: (result: SearchResult) => void;
}

export function SearchDialogResults({
  id,
  results,
  activeKey,
  onActivate,
  onSelect,
}: SearchDialogResultsProps) {
  const groups: { label: string; items: SearchResult[] }[] = [];

  for (const result of results) {
    const label = getSearchResultGroup(result);
    const group = groups[groups.length - 1];

    if (group?.label === label) group.items.push(result);
    else groups.push({ label, items: [result] });
  }

  const selectedIndex = results.findIndex((result) => getSearchResultKey(result) === activeKey);
  const activeIndex = selectedIndex >= 0 ? selectedIndex : results.length ? 0 : -1;

  return (
    <div id={id} role="listbox" aria-label="Search results" className="search-dialog__results">
      {groups.map((group) => (
        <div
          key={group.label}
          role="group"
          aria-label={group.label}
          className="search-dialog__group"
        >
          <div aria-hidden="true" className="search-dialog__group-label">
            {group.label}
          </div>
          {group.items.map((result) => {
            const key = getSearchResultKey(result);
            const index = results.indexOf(result);

            return (
              <SearchResultRow
                key={key}
                id={`${id}-${index}`}
                result={result}
                active={index === activeIndex}
                onActivate={() => onActivate(key)}
                onSelect={() => onSelect(result)}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
