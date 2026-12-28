import { render } from "@testing-library/react";
import { expect, it } from "vitest";

import { CalendarServiceIcon } from "./CalendarServiceIcon";
import type { SetupServiceId } from "./setup/calendarServices";

const ARTWORK: Partial<Record<SetupServiceId, string>> = {
  google: "google-calendar",
  outlook: "microsoft-outlook",
  icloud: "icloud",
  nextcloud: "nextcloud",
  fastmail: "fastmail",
  radicale: "radicale",
};
const PICTOGRAMS: readonly SetupServiceId[] = ["caldav", "subscription", "local", "import"];

it.each(["small", "regular"] as const)("draws the bundled %s artwork of a service", (size) => {
  for (const [service, file] of Object.entries(ARTWORK)) {
    const { container } = render(
      <CalendarServiceIcon service={service as SetupServiceId} size={size} />,
    );
    const image = container.querySelector("img")!;

    expect(image.getAttribute("src")).toBe(`/assets/providers/${file}.svg?no-inline`);
    expect(image.alt).toBe("");
  }
});

it("draws a different pictogram where there is no brand", () => {
  const drawings = PICTOGRAMS.map((service) => {
    const { container } = render(<CalendarServiceIcon service={service} />);

    expect(container.querySelector("img")).toBeNull();
    return container.querySelector("svg")!.innerHTML;
  });

  expect(new Set(drawings).size).toBe(PICTOGRAMS.length);
});
