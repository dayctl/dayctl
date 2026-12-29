import { expect, it } from "vitest";

import { TASK_NOTES_LIMIT } from "./taskValidation";
import { isSlowMarkdown } from "./taskMarkdownLimits";

const fill = (text: string) =>
  text.repeat(Math.ceil(TASK_NOTES_LIMIT / text.length)).slice(0, TASK_NOTES_LIMIT);

it.each([
  ["nested numbers", fill("1. ")],
  ["nested bullets", fill("- ")],
  ["nested quotes", fill(">")],
  ["nested emphasis", `${"*".repeat(9_999)}a${"*".repeat(10_000)}`],
  ["open emphasis", fill("*a_ ")],
  ["open emphasis over several lines", fill("*a_ *a_ *a_ *a_\n")],
  ["open instructions", fill("a<?")],
  ["nested links", `${"[".repeat(10_000)}a${"]".repeat(9_999)}`],
  ["setext headings", fill("a\n=\n")],
  ["short nested items", fill("- a\n  - b\n")],
  ["repeated short nesting", fill("1. 1. 1. 1\n")],
  ["deep lazy lines", `${"- ".repeat(99)}a\n${fill("b\n")}`],
])("refuses %s", (_, text) => {
  expect(isSlowMarkdown(text)).toBe(true);
});

it.each([
  ["prose", fill("Lorem *ipsum* dolor sit amet, consectetur.\n\n")],
  ["a formatted list", fill("- item **bold** and _soft_\n")],
  ["a numbered list", fill("12. a longer numbered item with **bold** words in it\n")],
  ["a nested list", fill("- a longer item\n  - with a second item\n    - and a third\n")],
  ["links", fill("[a](https://example.com/a) ")],
  ["quotes", fill("> > quoted text that goes on\n")],
  [
    "rules",
    fill(
      "some text between the rules, long enough to be a sentence or two\n\n* * * * * * * *\n\n----------\n\n",
    ),
  ],
  ["Windows line endings", fill("- item **bold**\r\n")],
])("allows full notes with %s", (_, text) => {
  expect(isSlowMarkdown(text)).toBe(false);
});
