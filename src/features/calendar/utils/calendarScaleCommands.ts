import type { Command, CommandRegistry } from "../../../app/commands/command.types";
import { DEFAULT_PREFERENCES } from "../../../app/preferences/preferenceDefaults";
import type { Preferences } from "../../../app/preferences/preferenceDefaults";
import { INTERFACE_SCALES } from "../../../app/preferences/preferenceOptions";
import { tauriInterfaceScale } from "../../../platform/tauri/interfaceScale";
import { INTERFACE_SCALE_OPTIONS, parseSize } from "../../settings/utils/settingsOptions";
import { choose } from "./calendarThemeCommands";

interface ScaleCommandContext {
  preferences: Pick<Preferences, "interfaceScale">;
  update: (patch: Pick<Preferences, "interfaceScale">) => void;
}

export function createScaleCommands({
  preferences: { interfaceScale },
  update,
}: ScaleCommandContext): CommandRegistry {
  const availability: Pick<Command, "enabled" | "unavailable"> = {
    enabled: tauriInterfaceScale.supported(),
    unavailable: "Use the zoom of your browser instead.",
  };
  const step = (by: number): Command => ({
    ...availability,
    execute: () => {
      const next = INTERFACE_SCALES[INTERFACE_SCALES.indexOf(interfaceScale) + by];

      if (next) update({ interfaceScale: next });
    },
  });

  return {
    "appearance.scale": {
      ...choose(
        INTERFACE_SCALE_OPTIONS,
        String(interfaceScale),
        (label) => `Use ${label} interface scale`,
        (value) => update({ interfaceScale: parseSize(INTERFACE_SCALES, value, interfaceScale) }),
      ),
      ...availability,
    },
    "scale.increase": step(1),
    "scale.decrease": step(-1),
    "scale.reset": {
      ...availability,
      execute: () => update({ interfaceScale: DEFAULT_PREFERENCES.interfaceScale }),
    },
  };
}
