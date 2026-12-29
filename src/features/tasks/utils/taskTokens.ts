import type { CommandOption } from "../../../app/commands/command.types";
import type { TaskPriority } from "../task.types";
import type { TaskPlace } from "./taskActions";
import type { TaskDraft } from "./taskChanges";
import { parseTaskPriority, TASK_PRIORITIES, TASK_PRIORITY_LABELS } from "./taskFilter";
import type { TaskIndex } from "./taskIndex";
import { getTaskLists } from "./taskLists";
import { isTaskTag } from "./taskValidation";
import { countTasks } from "./taskViews";

type TaskTokenKind = "list" | "tag" | "priority" | "date";

export interface TaskToken {
  kind: TaskTokenKind;
  value: string;
  label: string;
}

interface TaskTokenSuggestion extends TaskToken {
  detail?: string;
  color?: string;
  exact: boolean;
  isNew?: boolean;
}

export interface TaskTokenValue {
  text: string;
  tokens: readonly TaskToken[];
}

export const EMPTY_TOKEN_VALUE: TaskTokenValue = { text: "", tokens: [] };

interface ActiveToken {
  kind: TaskTokenKind;
  query: string;
  start: number;
}

export type DateChoices = (query: string) => readonly CommandOption[];

const KINDS: Readonly<Record<string, TaskTokenKind>> = {
  "@": "list",
  "#": "tag",
  "!": "priority",
  "^": "date",
};
const ACTIVE = /(?:^|\s)([@#!^])([^@#!^]*)$/;
const MAX_SUGGESTIONS = 7;

export function getActiveToken(text: string): ActiveToken | null {
  const match = ACTIVE.exec(text);
  if (!match) return null;

  const kind = KINDS[match[1]];
  const query = match[2];
  if (/^\s/.test(query) || ((kind === "tag" || kind === "priority") && /\s/.test(query))) {
    return null;
  }

  return { kind, query, start: text.length - query.length - 1 };
}

function listChoices(index: TaskIndex): TaskToken[] {
  return getTaskLists(index.data.lists).map(({ id, name }) => ({
    kind: "list",
    value: id,
    label: name,
  }));
}

function tagChoices(index: TaskIndex, query: string, create: boolean): TaskTokenSuggestion[] {
  const known = countTasks(index).tags;
  const typed = query.toLowerCase();
  const tags = known.map(({ tag, count }) => ({
    kind: "tag" as const,
    value: tag,
    label: tag,
    detail: String(count),
    exact: tag.toLowerCase() === typed,
  }));
  const isNew =
    create && isTaskTag(query) && !/^\d+$/.test(query) && !tags.some(({ exact }) => exact);

  return isNew
    ? [
        ...tags,
        {
          kind: "tag",
          value: query,
          label: query,
          detail: "New tag",
          exact: true,
          isNew: true,
        },
      ]
    : tags;
}

export function getTokenSuggestions(
  { kind, query }: Pick<ActiveToken, "kind" | "query">,
  index: TaskIndex,
  dates: DateChoices,
  create = true,
): TaskTokenSuggestion[] {
  const typed = query.trim().toLowerCase();
  if (kind === "date") {
    return dates(query)
      .slice(0, MAX_SUGGESTIONS)
      .map(({ value, label, detail, input }) => ({
        kind,
        value,
        label,
        detail,
        exact: typed !== "" && (input ?? label).toLowerCase() === typed,
      }));
  }

  const choices: TaskTokenSuggestion[] =
    kind === "tag"
      ? tagChoices(index, query.trim(), create)
      : (kind === "list"
          ? listChoices(index)
          : TASK_PRIORITIES.map((name, priority) => ({
              kind,
              value: name,
              label: TASK_PRIORITY_LABELS[priority as TaskPriority],
            })).reverse()
        ).map((choice) => ({ ...choice, exact: choice.label.toLowerCase() === typed }));
  const starts = choices
    .filter(({ label }) => label.toLowerCase().startsWith(typed))
    .sort((a, b) => Number(b.exact && !b.isNew) - Number(a.exact && !a.isNew));
  const contains = choices.filter(
    ({ label }) => !label.toLowerCase().startsWith(typed) && label.toLowerCase().includes(typed),
  );

  return [...starts, ...contains].slice(0, MAX_SUGGESTIONS);
}

export function addToken(tokens: readonly TaskToken[], { kind, value, label }: TaskToken) {
  const rest = tokens.filter(
    (token) =>
      token.kind !== kind || (kind === "tag" && token.value.toLowerCase() !== value.toLowerCase()),
  );

  return [...rest, { kind, value, label }];
}

export function readTokens(text: string, index: TaskIndex, dates: DateChoices): TaskTokenValue {
  const words = text.split(" ");
  let kept = "";
  let tokens: readonly TaskToken[] = [];

  for (const word of words) {
    kept = kept ? `${kept} ${word}` : word;
    const active = getActiveToken(kept);
    const found = active && getTokenSuggestions(active, index, dates).find(({ exact }) => exact);
    if (!active || !found) continue;

    tokens = addToken(tokens, found);
    kept = kept.slice(0, active.start).trimEnd();
  }

  return { text: kept.trim(), tokens };
}

function getDateDraft(value: string): Partial<TaskDraft> {
  return value.includes(" ") ? {} : { scheduledDate: value, someday: false };
}

export function getTokenPlace(tokens: readonly TaskToken[], duration: number): TaskPlace | null {
  const [date, minute] = tokens.find(({ kind }) => kind === "date")?.value.split(" ") ?? [];

  return minute === undefined ? null : { date, minute: Number(minute), duration };
}

export function getTokenDraft(tokens: readonly TaskToken[]): Omit<TaskDraft, "title"> {
  const get = (kind: TaskTokenKind) => tokens.find((token) => token.kind === kind)?.value;
  const list = get("list");
  const priority = parseTaskPriority(get("priority") ?? "");
  const date = get("date");
  const tags = tokens.filter(({ kind }) => kind === "tag").map(({ value }) => value);

  return {
    ...(list !== undefined && { listId: list }),
    ...(priority !== null && { priority }),
    ...(date !== undefined && { ...getDateDraft(date) }),
    ...(tags.length > 0 && { tags }),
  };
}

export function uniqueTags(tags: readonly string[]): string[] {
  return [...new Map(tags.map((tag) => [tag.toLowerCase(), tag])).values()];
}
