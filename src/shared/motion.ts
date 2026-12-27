export type MotionRole =
  "feedback" | "overlay" | "navigation" | "settle" | "create" | "remove" | "complete";
export type MotionEasing = "standard" | "enter" | "exit" | "spring";

export function isMotionEnabled(): boolean {
  return (
    document.documentElement.dataset.motion !== "off" &&
    !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

export function parseDuration(value: string): number {
  const amount = Number.parseFloat(value) || 0;

  return /\ds\s*$/.test(value) ? amount * 1000 : amount;
}

export function readMotion(role: MotionRole, easing: MotionEasing) {
  const styles = getComputedStyle(document.documentElement);

  return {
    duration: parseDuration(styles.getPropertyValue(`--motion-duration-${role}`)),
    easing: styles.getPropertyValue(`--motion-easing-${easing}`).trim() || "ease-out",
  };
}

export function playMotion(
  element: Element,
  keyframes: Keyframe[],
  role: MotionRole,
  easing: MotionEasing,
): Animation | null {
  if (!isMotionEnabled() || typeof element.animate !== "function") return null;

  return element.animate(keyframes, readMotion(role, easing));
}
