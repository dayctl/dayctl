export function preserveScroll(container: HTMLElement, change: () => void) {
  const scrolled = [container, ...container.querySelectorAll<HTMLElement>("*")]
    .filter((node) => node.scrollTop > 0)
    .map((node) => [node, node.scrollTop] as const);

  change();
  for (const [node, top] of scrolled) node.scrollTop = top;
}
