import type { KeyboardEvent } from "react";

export function getMoveStep({ altKey, key }: KeyboardEvent): -1 | 1 | null {
  if (!altKey) return null;
  if (key === "ArrowUp") return -1;
  return key === "ArrowDown" ? 1 : null;
}
