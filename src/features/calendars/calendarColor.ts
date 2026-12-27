import type { CSSProperties } from "react";

export const DEFAULT_CALENDAR_ID = "local-personal";
export const DEFAULT_CALENDAR_COLOR = "#64748b";

const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

export function normalizeCalendarColor(color?: string | null): string {
  return typeof color === "string" && HEX_COLOR_PATTERN.test(color)
    ? color.toLowerCase()
    : DEFAULT_CALENDAR_COLOR;
}

export function getCalendarColorStyle(
  color?: string | null,
): CSSProperties & { "--calendar-color": string } {
  return {
    "--calendar-color": normalizeCalendarColor(color),
  };
}

export function getCalendarContrastColor(color: string): string {
  const normalized = normalizeCalendarColor(color);

  const channels = [1, 3, 5].map(
    (index) => Number.parseInt(normalized.slice(index, index + 2), 16) / 255,
  );

  const [red, green, blue] = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );

  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;

  return luminance > 0.3 ? "#000000" : "#ffffff";
}
