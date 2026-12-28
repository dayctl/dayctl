const STRIPPED = [
  "id",
  "name",
  "for",
  "aria-controls",
  "aria-labelledby",
  "data-sortable-id",
  "data-calendar-id",
];

export function createSortablePreview(source: HTMLElement): HTMLElement {
  const preview = source.cloneNode(true) as HTMLElement;

  for (const node of [preview, ...preview.querySelectorAll("*")]) {
    STRIPPED.forEach((attribute) => node.removeAttribute(attribute));
  }

  preview.classList.add("ds-sortable-overlay");

  return preview;
}
