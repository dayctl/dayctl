export function isMotionEnabled(): boolean {
  return (
    document.documentElement.dataset.motion !== "off" &&
    !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}
