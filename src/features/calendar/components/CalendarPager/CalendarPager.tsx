import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

import type { CalendarPeriodPage } from "../../utils/calendarPeriod";
import "./CalendarPager.css";

interface CalendarPagerProps {
  pages: readonly CalendarPeriodPage[];
  className?: string;
  children: (page: CalendarPeriodPage) => ReactNode;
}

export function CalendarPager({ pages, className = "", children }: CalendarPagerProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const pageKeys = pages.map((page) => page.key).join("|");

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const page = entry.target as HTMLElement;
          const visible = entry.isIntersecting && entry.intersectionRatio > 0;
          page.toggleAttribute("aria-hidden", !visible);
          page.inert = !visible;
          page.dataset.pagerVisible = String(visible);
        }
      },
      { root, threshold: 0 },
    );
    root
      .querySelectorAll<HTMLElement>("[data-pager-page]")
      .forEach((page) => observer.observe(page));
    return () => observer.disconnect();
  }, [pageKeys]);

  return (
    <div ref={rootRef} className={`calendar-pager ${className}`}>
      <div className="calendar-pager__track" data-pager-track>
        {pages.map((page) => (
          <div
            key={page.key}
            className="calendar-pager__page"
            data-pager-page
            data-pager-date={page.key}
            data-pager-current={page.offset === 0 || undefined}
            aria-hidden={page.offset !== 0 || undefined}
            inert={page.offset !== 0}
          >
            {children(page)}
          </div>
        ))}
      </div>
    </div>
  );
}
