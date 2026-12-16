import { describe, expect, it } from "vitest";

import { readFileSync } from "node:fs";

import { DEFAULT_THEME_ID, THEMES, findTheme } from "./themes";
import type { ThemeMode } from "./themes";

type Rgb = [number, number, number];

const MODES: readonly ThemeMode[] = ["light", "dark"];
const HUES = ["yellow", "green", "blue", "purple", "red", "gray"] as const;
const STATUSES = ["success", "warning", "danger", "info"] as const;
const CALENDAR_COLORS = [
  "#d50000",
  "#e67c73",
  "#f4511e",
  "#f6bf26",
  "#33b679",
  "#0b8043",
  "#039be5",
  "#3f51b5",
  "#8e24aa",
  "#616161",
  "#64748b",
];

function rgb(color: string): Rgb {
  return [1, 3, 5].map((index) => parseInt(color.slice(index, index + 2), 16)) as Rgb;
}

function luminance(color: string): number {
  const [red, green, blue] = rgb(color).map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(foreground: string, background: string): number {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);

  return (lighter + 0.05) / (darker + 0.05);
}

function mix(color: string, base: string, strength: number): string {
  const [a, b] = [rgb(color), rgb(base)];

  return `#${a
    .map((value, index) =>
      Math.round(value * strength + b[index] * (1 - strength))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

const tokens = readFileSync("src/design-system/tokens.css", "utf8");
const selectedStrength = Number(/--calendar-event-selected-strength: (\d+)%/.exec(tokens)?.[1]);

describe("theme registry", () => {
  it("has unique stable identifiers and a registered default", () => {
    expect(THEMES.map((theme) => theme.id)).toEqual([
      "yellowey",
      "dracula",
      "catppuccin",
      "nord",
      "gruvbox",
      "solarized",
      "tokyo-night",
    ]);
    expect(findTheme(DEFAULT_THEME_ID)?.id).toBe("yellowey");
    expect(findTheme("missing")).toBeUndefined();
    expect(findTheme(undefined)).toBeUndefined();
  });

  it("names a light and a dark variant for every theme", () => {
    expect(THEMES.map((theme) => `${theme.names.light} / ${theme.names.dark}`)).toEqual([
      "Light / Dark",
      "Alucard / Dracula",
      "Latte / Mocha",
      "Light / Dark",
      "Light / Dark",
      "Light / Dark",
      "Day / Night",
    ]);
  });
});

describe.each(THEMES.flatMap((theme) => MODES.map((mode) => [theme, mode] as const)))(
  "contrast of %$ palettes",
  (theme, mode) => {
    const palette = theme[mode];
    const label = `${theme.id} ${mode}`;
    const grounds = [palette.background, palette.surface, palette["surface-muted"]];

    it(`${label}: body text reaches 4.5:1 on every surface`, () => {
      for (const token of ["text", "text-secondary", "text-tertiary"]) {
        for (const ground of grounds) {
          expect(contrast(palette[token], ground), `${token} on ${ground}`).toBeGreaterThanOrEqual(
            4.5,
          );
        }
      }
    });

    it(`${label}: text hierarchy never inverts`, () => {
      const emphasis = (token: string) => contrast(palette[token], palette.background);

      expect(emphasis("text")).toBeGreaterThanOrEqual(emphasis("text-secondary"));
      expect(emphasis("text-secondary")).toBeGreaterThanOrEqual(emphasis("text-tertiary"));
    });

    it(`${label}: accent foreground reaches 4.5:1 on the accent`, () => {
      expect(contrast(palette["accent-foreground"], palette.accent)).toBeGreaterThanOrEqual(4.5);
    });

    it(`${label}: status colors reach 4.5:1 on surfaces and their subtle fill`, () => {
      for (const status of STATUSES) {
        for (const ground of [...grounds, palette[`${status}-subtle`]]) {
          expect(
            contrast(palette[status], ground),
            `${status} on ${ground}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    });

    it(`${label}: event text reaches 4.5:1 on its event fill`, () => {
      for (const hue of HUES) {
        expect(
          contrast(palette[`event-${hue}-text`], palette[`event-${hue}`]),
          hue,
        ).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`${label}: the current-time line reaches 3:1 on the background`, () => {
      expect(contrast(palette["time-grid-now"], palette.background)).toBeGreaterThanOrEqual(3);
    });

    it(`${label}: primary text stays readable on selected calendar events`, () => {
      for (const color of CALENDAR_COLORS) {
        const fill = mix(color, palette.background, selectedStrength / 100);

        expect(contrast(palette.text, fill), color).toBeGreaterThanOrEqual(4.5);
      }
    });
  },
);
