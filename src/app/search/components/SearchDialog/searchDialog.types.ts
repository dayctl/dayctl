import type { CommandId } from "../../../commands/command.types";

export interface EventSearchResult {
  kind: "event";
  id: string;
  title: string;
  subtitle: string;
  color?: string;
}

export interface CommandSearchResult {
  kind: "command";
  id: CommandId;
  title: string;
  group: string;
  shortcut?: string;
}

export type SearchResult = EventSearchResult | CommandSearchResult;

export type SearchMode = "search" | "palette";

export interface SearchDialogProps {
  open: boolean;
  mode: SearchMode;
  query: string;
  results: readonly SearchResult[];
  loading?: boolean;
  error?: string | null;
  notice?: string | null;
  onQueryChange: (query: string) => void;
  onOpenChange: (open: boolean) => void;
  onSelect: (result: SearchResult) => boolean | void;
}

export function getSearchResultKey(result: SearchResult): string {
  return `${result.kind}:${result.id}`;
}
