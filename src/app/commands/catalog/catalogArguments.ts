import type { CommandArgument } from "../command.types";

export const VISIBILITY_ARGUMENT: CommandArgument = {
  kind: "choice",
  name: "show|hide|toggle",
  prompt: "Show or hide",
  optional: true,
  searchable: false,
};

export const CALENDAR_ARGUMENT: CommandArgument = {
  kind: "choice",
  name: "calendar",
  prompt: "Choose a calendar",
};
