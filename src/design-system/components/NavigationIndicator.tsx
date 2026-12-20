import { useLayoutEffect, useRef } from "react";

interface NavigationIndicatorProps {
  active: string;
  className?: string;
}

export function NavigationIndicator({ active, className }: NavigationIndicatorProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const placed = useRef("");
  const activeRef = useRef(active);
  const update = useRef<((animate: boolean) => void) | null>(null);

  useLayoutEffect(() => {
    const indicator = ref.current;
    const container = indicator?.parentElement;
    if (!indicator || !container) return;

    function place(animate: boolean) {
      const current = container?.querySelector<HTMLElement>(
        `[data-navigation-id="${activeRef.current}"]`,
      );
      if (!indicator) return;
      indicator.hidden = !current;
      if (!current || !current.offsetParent) return;
      const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = current;
      const next = `${offsetLeft} ${offsetTop} ${offsetWidth} ${offsetHeight}`;
      if (next === placed.current) return;
      indicator.dataset.animate = String(animate && placed.current !== "");
      placed.current = next;
      indicator.style.translate = `${offsetLeft}px ${offsetTop}px`;
      indicator.style.width = `${offsetWidth}px`;
      indicator.style.height = `${offsetHeight}px`;
    }

    update.current = place;
    place(false);

    const size =
      typeof ResizeObserver === "function" ? new ResizeObserver(() => place(true)) : null;
    size?.observe(container);
    container.querySelectorAll<HTMLElement>("[data-navigation-id]").forEach((item) => {
      size?.observe(item);
    });
    const structure = new MutationObserver(() => {
      container.querySelectorAll<HTMLElement>("[data-navigation-id]").forEach((item) => {
        size?.observe(item);
      });
      place(true);
    });
    structure.observe(container, { childList: true });

    return () => {
      update.current = null;
      structure.disconnect();
      size?.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    activeRef.current = active;
    update.current?.(true);
  }, [active]);

  return (
    <span
      ref={ref}
      className={className ? `ds-navigation-indicator ${className}` : "ds-navigation-indicator"}
      aria-hidden="true"
    />
  );
}
