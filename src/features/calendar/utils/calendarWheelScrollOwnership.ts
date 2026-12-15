export function getHorizontalScrollables(target: EventTarget | null, root: HTMLElement) {
  const scrollables: HTMLElement[] = [];
  let element = target instanceof Element ? target : null;

  while (element && element !== root) {
    const style = window.getComputedStyle(element);
    const scrollable =
      /(auto|scroll)/.test(style.overflowX) && element.scrollWidth > element.clientWidth;

    if (scrollable) scrollables.push(element as HTMLElement);
    element = element.parentElement;
  }

  return scrollables;
}

export function canNestedScrollerConsume(scrollables: readonly HTMLElement[], delta: number) {
  return scrollables.some((element) =>
    delta < 0
      ? element.scrollLeft > 0
      : element.scrollLeft + element.clientWidth < element.scrollWidth,
  );
}
