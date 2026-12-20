export function isMotionEnabled(): boolean {
  const { motion } = document.documentElement.dataset;

  if (motion === "off") return false;

  return motion === "on" || !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
