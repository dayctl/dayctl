import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it } from "vitest";

import { SearchField } from "./SearchField";

afterEach(cleanup);

function Field() {
  const [value, setValue] = useState("");
  return <SearchField aria-label="Search" shortcut="/" value={value} onValueChange={setValue} />;
}

it("swaps the shortcut hint for a clear action that returns focus", () => {
  render(<Field />);
  const input = screen.getByRole<HTMLInputElement>("searchbox", { name: "Search" });
  expect(screen.getByText("/")).toBeTruthy();

  fireEvent.change(input, { target: { value: "time" } });
  expect(screen.queryByText("/")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Clear search" }));

  expect(input.value).toBe("");
  expect(document.activeElement).toBe(input);
});
