const TEXT_TARGETS = [
  "input",
  "textarea",
  "select",
  '[contenteditable]:not([contenteditable="false"])',
  '[role="textbox"]',
];

const BLOCKING_TARGETS = [
  '[role="dialog"]:not([data-keyboard-commands])',
  '[role="menu"]',
  '[role="listbox"]',
  "[data-keyboard-ignore]",
];

const VIM_TARGETS = [...TEXT_TARGETS, "a[href]", '[role="combobox"]', ...BLOCKING_TARGETS].join(
  ",",
);
const APPLICATION_TARGETS = [...TEXT_TARGETS, ...BLOCKING_TARGETS].join(",");
const ACTIVATABLE_TARGETS = 'button, [role="button"], [role="switch"], [role="checkbox"], summary';

const SETTINGS_SEARCH_TARGETS = [...TEXT_TARGETS, ...BLOCKING_TARGETS, '[role="combobox"]'].join(
  ",",
);

export function isTextTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(TEXT_TARGETS.join(",")) !== null;
}

export function isSettingsSearchIgnoredTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(SETTINGS_SEARCH_TARGETS) !== null;
}

const CLOSED_SELECT = 'button[role="combobox"][aria-expanded="false"]';

export function isVimIgnoredTarget(target: EventTarget | null, token: string): boolean {
  if (token === "Escape" && target instanceof Element && target.closest(CLOSED_SELECT)) {
    return target.parentElement?.closest(BLOCKING_TARGETS.join(",")) != null;
  }

  return (
    target instanceof Element &&
    (target.closest(VIM_TARGETS) !== null ||
      (token !== "Escape" && target.closest("[data-keyboard-isolated]") !== null) ||
      ((token === "Enter" || token === "Space") && target.closest(ACTIVATABLE_TARGETS) !== null))
  );
}

export function isWorkspaceTarget(target: EventTarget | null): boolean {
  return (
    !(target instanceof Element) ||
    target === document.body ||
    target === document.documentElement ||
    target.closest("[data-keyboard-region]")?.getAttribute("data-keyboard-region") === "workspace"
  );
}

export function isApplicationIgnoredTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    (target.closest(APPLICATION_TARGETS) !== null ||
      target.closest("[data-settings-search]") !== null)
  );
}
