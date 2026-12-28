import type { CommandIssue } from "../commands/commandAliases";
import { resolveCommandKeyboard } from "../keyboard/commandBindings";
import type { Preferences } from "../preferences/preferenceDefaults";

import { encodedLeaves, leaves, isSameValue } from "./configurationValues";
import type { ConfigurationUpdate } from "./configurationValues";
import type { ConfigurationField } from "./configurationSchema";

export interface ConfigurationIssue {
  path: readonly string[];
  message: string;
}

export function findCommandIssues(preferences: Preferences): ConfigurationIssue[] {
  const { aliasIssues, bindingIssues } = resolveCommandKeyboard(preferences);
  const describeIssue = (table: string, { key, message }: CommandIssue) => ({
    path: [table, key],
    message: `${table}.${key}: ${message}`,
  });

  return [
    ...aliasIssues.map((issue) => describeIssue("aliases", issue)),
    ...bindingIssues.map((issue) => describeIssue("keybindings", issue)),
  ];
}

export function describe(value: unknown): string {
  return JSON.stringify(value) ?? String(value);
}

export function findFieldIssues(
  field: ConfigurationField,
  written: unknown,
  preferences: Preferences,
): ConfigurationIssue[] {
  const accepted = encodedLeaves(field, preferences);
  const issue = ({ path, value }: ConfigurationUpdate) => ({
    path,
    message: `${path.join(".")} is ${describe(value)}. Expected ${field.expected}.`,
  });

  return leaves(written, field.key.split("."))
    .filter(({ path, value }) => {
      const match = accepted.get(JSON.stringify(path))?.value;

      return !(field.matches ?? isSameValue)(value, match);
    })
    .map(issue);
}
