export interface PanelWidthLimits {
  readonly default: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export function clampPanelWidth(width: unknown, limits: PanelWidthLimits): number {
  if (typeof width !== "number" || !Number.isFinite(width)) {
    return limits.default;
  }

  return Math.round(Math.max(limits.min, Math.min(limits.max, width)));
}
