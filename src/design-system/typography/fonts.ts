import manifest from "../../../config/fonts.json";

export interface FontDefinition {
  id: string;
  label: string;
  family?: string;
}

export const FONTS: readonly FontDefinition[] = manifest.fonts;
export const DEFAULT_FONT_ID: string = manifest.default;

export function findFont(id: unknown): FontDefinition | undefined {
  return FONTS.find((font) => font.id === id);
}
