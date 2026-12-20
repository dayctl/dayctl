const SWIPE = {
  fallbackDistance: 64,
  distanceRatio: 0.35,
  maximumDistance: 240,
  flickVelocity: 0.4,
  flickDistance: 32,
  settleVelocity: 1.8,
  minimumSettleMs: 160,
  maximumSettleMs: 220,
} as const;

export function getSwipeDirection(dx: number, velocity: number, width: number): -1 | 0 | 1 {
  const distance = width
    ? Math.min(width * SWIPE.distanceRatio, SWIPE.maximumDistance)
    : SWIPE.fallbackDistance;
  const flicked = Math.abs(velocity) >= SWIPE.flickVelocity;
  const accepted = flicked
    ? Math.sign(velocity) === Math.sign(dx) && Math.abs(dx) >= SWIPE.flickDistance
    : Math.abs(dx) >= distance;

  if (!accepted) {
    return 0;
  }

  return dx < 0 ? 1 : -1;
}

export function getSettleDuration(remaining: number, velocity: number): number {
  const duration = Math.abs(remaining) / Math.max(Math.abs(velocity), SWIPE.settleVelocity);

  return Math.round(
    Math.max(SWIPE.minimumSettleMs, Math.min(SWIPE.maximumSettleMs, duration * 1.4)),
  );
}
