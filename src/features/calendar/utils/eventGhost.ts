const KEPT_ATTRIBUTES = new Set(["class", "style", "data-first", "data-last", "data-sync-state"]);
const POSITION_PROPERTIES = ["top", "left", "width", "height", "grid-row", "grid-column"];

export function cloneEventElement(source: HTMLElement): HTMLElement {
  const ghost = source.cloneNode(true) as HTMLElement;

  for (const { name } of [...ghost.attributes]) {
    if (!KEPT_ATTRIBUTES.has(name)) ghost.removeAttribute(name);
  }

  POSITION_PROPERTIES.forEach((property) => ghost.style.removeProperty(property));
  ghost.style.setProperty(
    "--calendar-color",
    getComputedStyle(source).getPropertyValue("--calendar-color"),
  );
  ghost.classList.add("calendar-type");
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;

  return ghost;
}
