import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { DropdownMenu } from "./DropdownMenu";

afterEach(cleanup);

async function choose(onSelect: () => void) {
  render(
    <>
      <DropdownMenu label="Actions" items={[{ label: "Run", onSelect }]} />
      <input aria-label="Name" />
    </>,
  );
  fireEvent.keyDown(screen.getByRole("button", { name: "Actions" }), { key: "Enter" });
  fireEvent.keyDown(await screen.findByRole("menuitem", { name: "Run" }), { key: "Enter" });
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
}

it("returns focus to the trigger after an action", async () => {
  await choose(() => undefined);
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Actions" }));
});

it("leaves focus where the chosen action moved it", async () => {
  await choose(() => setTimeout(() => screen.getByLabelText("Name").focus()));
  expect(document.activeElement).toBe(screen.getByLabelText("Name"));
});
