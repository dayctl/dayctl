import type { Preferences } from "../preferences/preferenceDefaults";

export type DemoAppearance = Pick<Preferences, "appearance" | "theme" | "darkTheme" | "accent">;

export type DemoMessage =
  | { type: "dayctl-demo:ready" }
  | { type: "dayctl-demo:leave" }
  | { type: "dayctl-demo:appearance"; appearance: DemoAppearance }
  | { type: "dayctl-demo:scroll"; left: number; top: number };

export function postToHost(message: DemoMessage): void {
  if (window.parent !== window) window.parent.postMessage(message, window.location.origin);
}

export function readAppearance(event: MessageEvent<unknown>): Partial<DemoAppearance> | null {
  if (event.origin !== window.location.origin) return null;

  const { data } = event;

  if (typeof data !== "object" || data === null) return null;

  const { type, appearance } = data as Record<string, unknown>;

  return type === "dayctl-demo:set-appearance" && typeof appearance === "object"
    ? appearance
    : null;
}
