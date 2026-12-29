import type { CommandId } from "../../../commands/command.types";

export interface EventSearchResult {
  kind: "event";
  id: string;
  title: string;
  subtitle: string;
  color?: string;
}

export interface TaskSearchResult {
  kind: "task";
  id: string;
  title: string;
  subtitle: string;
  completed: boolean;
  color?: string;
}

export interface CommandSearchResult {
  kind: "command";
  id: CommandId;
  title: string;
  group: string;
  argument?: string;
  shortcut?: string;
  detail?: string;
  color?: string;
  selected?: boolean;
  disabled?: boolean;
  nested?: boolean;
}

export interface SearchStep {
  label: string;
  prompt: string;
}

export type SearchResult = EventSearchResult | TaskSearchResult | CommandSearchResult;

export type SearchMode = "search" | "palette";

export interface SearchRequest {
  mode: SearchMode;
  query?: string;
  command?: CommandId;
}

export interface SearchDialogProps {
  open: boolean;
  mode: SearchMode;
  query: string;
  step?: SearchStep | null;
  results: readonly SearchResult[];
  loading?: boolean;
  error?: string | null;
  notice?: string | null;
  onQueryChange: (query: string) => void;
  onOpenChange: (open: boolean) => void;
  onBack?: () => void;
  onSelect: (result: SearchResult) => boolean | void;
}

export function getSearchResultGroup(result: SearchResult): string {
  if (result.kind === "command") return result.group;

  return result.kind === "event" ? "Events" : "Tasks";
}

export function getSearchResultKey(result: SearchResult): string {
  return result.kind !== "command"
    ? `${result.kind}:${result.id}`
    : ["command", result.id, result.argument, result.group, result.title].join(":");
}
