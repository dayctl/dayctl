import { expect } from "@playwright/test";
import type { Locator } from "@playwright/test";

const audit = (root: HTMLElement) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  const paint = (layers: string[]) => {
    context.clearRect(0, 0, 1, 1);
    for (const layer of layers) {
      context.fillStyle = layer;
      context.fillRect(0, 0, 1, 1);
    }
    return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const luminance = (rgb: number[]) => {
    const [red, green, blue] = rgb.map((value) => {
      const channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const shown = (element: Element) => element.checkVisibility() && !element.closest(".sr-only");
  const problems: string[] = [];

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const element = walker.currentNode.parentElement!;
    const text = walker.currentNode.textContent!.trim();
    if (!text || !shown(element)) continue;
    if (element.closest(":disabled, [aria-disabled=true], [data-disabled], style, option"))
      continue;
    const backgrounds: string[] = [];
    for (let node: Element | null = element; node; node = node.parentElement) {
      backgrounds.unshift(getComputedStyle(node).backgroundColor);
    }
    const levels = [
      luminance(paint(backgrounds)),
      luminance(paint([...backgrounds, getComputedStyle(element).color])),
    ].sort((first, second) => second - first);
    const ratio = (levels[0] + 0.05) / (levels[1] + 0.05);
    if (ratio < 4.5) problems.push(`contrast ${ratio.toFixed(2)}: ${text.slice(0, 40)}`);
  }

  for (const control of root.querySelectorAll<HTMLElement>(
    "button, input:not([type=file]), [role=combobox], summary",
  )) {
    if (!shown(control) || control.closest("[aria-hidden=true]")) continue;
    const name =
      control.getAttribute("aria-label") ??
      (control.closest("label")?.textContent || control.textContent);
    if (!name?.trim()) problems.push(`no name: ${control.outerHTML.slice(0, 80)}`);
    const { width, height } = control.getBoundingClientRect();
    const reach = control.matches("[role=checkbox], summary") ? 14 : 24;
    if (width < reach || height < reach) problems.push(`small target ${width}x${height}: ${name}`);
  }

  const sideways = root.scrollWidth - root.clientWidth;
  if (sideways > 0) problems.push(`scrolls sideways by ${sideways}`);
  return problems;
};

const settle = () =>
  Promise.allSettled(
    document
      .getAnimations()
      .filter(({ effect }) => effect?.getComputedTiming().endTime !== Infinity)
      .map(({ finished }) => finished),
  ).then(() => undefined);

export async function expectReadable(root: Locator) {
  await expect(root).toBeVisible();
  await root.evaluate(settle);
  const box = (await root.boundingBox())!;
  const viewport = root.page().viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  expect(await root.evaluate(audit)).toEqual([]);
}
