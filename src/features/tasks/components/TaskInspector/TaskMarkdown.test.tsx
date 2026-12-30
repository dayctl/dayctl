import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { TaskMarkdown } from "./TaskMarkdown";

it("shows raw HTML as text", () => {
  const { container } = render(
    <TaskMarkdown
      text={'<img src="x" onerror="alert(1)">\n\nHi <b>there</b>'}
      onOpenLink={vi.fn()}
    />,
  );

  expect(container.querySelector("img, b")).toBeNull();
  expect(container.textContent).toContain('<img src="x" onerror="alert(1)">');
});

it("never loads images and offers them as links", () => {
  const { container } = render(
    <TaskMarkdown text="![Plan](https://example.com/plan.png)" onOpenLink={vi.fn()} />,
  );

  expect(container.querySelector("img")).toBeNull();
  expect(screen.getByRole("link", { name: "Plan" }).getAttribute("href")).toBe(
    "https://example.com/plan.png",
  );
});

it("does not link unsafe addresses", () => {
  render(
    <TaskMarkdown
      text={
        "[a](javascript:alert(1)) [b](file:///etc/passwd) [c](data:text/html,x) http://example.com"
      }
      onOpenLink={vi.fn()}
    />,
  );

  expect(screen.queryAllByRole("link")).toHaveLength(0);
});

it("opens written and bare links through the handler", () => {
  const open = vi.fn();
  render(
    <TaskMarkdown
      text={"[Docs][d] and https://example.com/a.\n\n[d]: https://example.com/d"}
      onOpenLink={open}
    />,
  );

  for (const link of screen.getAllByRole("link")) fireEvent.click(link);

  expect(open.mock.calls).toEqual([["https://example.com/d"], ["https://example.com/a"]]);
});

it.each([
  ["extreme nesting", `${">".repeat(20_000)} end`],
  ["unclosed emphasis", "*a_ ".repeat(5_000)],
])("shows notes with %s as plain text", (_, text) => {
  const { container } = render(<TaskMarkdown text={text} onOpenLink={vi.fn()} />);

  expect(container.querySelector("blockquote, em")).toBeNull();
  expect(container.textContent).toBe(text);
});
