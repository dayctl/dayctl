const LIMIT = 50;

export function addToHistory(history: readonly string[], line: string): readonly string[] {
  const entry = line.trim();

  if (!entry) return history;

  return [...history.filter((item) => item !== entry), entry].slice(-LIMIT);
}

export function stepHistory(
  history: readonly string[],
  position: number | null,
  direction: -1 | 1,
): number | null {
  if (position === null) return direction < 0 && history.length > 0 ? history.length - 1 : null;

  const next = position + direction;

  return next >= history.length ? null : Math.max(0, next);
}
