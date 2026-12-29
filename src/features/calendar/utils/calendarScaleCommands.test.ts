import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { INTERFACE_SCALES } from "../../../app/preferences/preferenceOptions";
import type { InterfaceScale } from "../../../app/preferences/preferenceOptions";
import { tauriInterfaceScale } from "../../../platform/tauri/interfaceScale";
import { createScaleCommands } from "./calendarScaleCommands";

const supported = vi.spyOn(tauriInterfaceScale, "supported");

beforeEach(() => void supported.mockReturnValue(true));
afterEach(() => supported.mockReset());

function setup(interfaceScale: InterfaceScale) {
  const update = vi.fn();

  return { update, commands: createScaleCommands({ preferences: { interfaceScale }, update }) };
}

it.each([
  [80, 90, null],
  [100, 110, 90],
  [125, 150, 120],
  [150, null, 125],
] as const)("steps from %d%%", (scale, larger, smaller) => {
  const { commands, update } = setup(scale);

  commands["scale.increase"]?.execute();
  if (larger) expect(update).toHaveBeenLastCalledWith({ interfaceScale: larger });
  else expect(update).not.toHaveBeenCalled();
  update.mockClear();

  commands["scale.decrease"]?.execute();
  if (smaller) expect(update).toHaveBeenLastCalledWith({ interfaceScale: smaller });
  else expect(update).not.toHaveBeenCalled();
});

it("resets to 100% and sets one of the offered scales", () => {
  const { commands, update } = setup(150);

  commands["scale.reset"]?.execute();
  expect(update).toHaveBeenLastCalledWith({ interfaceScale: 100 });
  expect(commands["appearance.scale"]?.options?.("").map(({ value }) => Number(value))).toEqual([
    ...INTERFACE_SCALES,
  ]);
  commands["appearance.scale"]?.execute(1, "80");
  expect(update).toHaveBeenLastCalledWith({ interfaceScale: 80 });
});

it("points to the browser where the window cannot scale itself", () => {
  supported.mockReturnValue(false);

  for (const command of Object.values(setup(100).commands)) {
    expect(command).toMatchObject({
      enabled: false,
      unavailable: "Use the zoom of your browser instead.",
    });
  }
});
