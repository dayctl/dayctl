export const DRAG_THRESHOLD = {
  mouse: 5,
  touch: 10,
} as const;

export function exceedsDragThreshold(
  dx: number,
  dy: number,
  pointerType: string,
  scale = 1,
): boolean {
  const threshold = pointerType === "mouse" ? DRAG_THRESHOLD.mouse : DRAG_THRESHOLD.touch;

  return Math.hypot(dx, dy) >= threshold * scale;
}
