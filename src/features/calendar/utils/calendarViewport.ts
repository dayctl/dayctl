import { getDateKey } from "../../../shared/calendarDate";

export interface CalendarVisibleRange {
  startDate: string;
  endDate: string;
  referenceDate: Date;
}

function getVisibleMonthReference(pager: HTMLElement, bounds: DOMRect): Date | null {
  let reference: Date | null = null;
  let largestOverlap = 0;

  for (const page of pager.querySelectorAll<HTMLElement>("[data-pager-page][data-pager-date]")) {
    const rect = page.getBoundingClientRect();

    const overlap = Math.max(
      0,
      Math.min(rect.right, bounds.right) - Math.max(rect.left, bounds.left),
    );

    const current = page.hasAttribute("data-pager-current");

    if (
      page.dataset.pagerDate &&
      overlap > 0 &&
      (overlap > largestOverlap || (overlap === largestOverlap && current))
    ) {
      largestOverlap = overlap;
      reference = new Date(`${page.dataset.pagerDate}T00:00`);
    }
  }

  return reference;
}

export function getCalendarVisibleRange(root: HTMLElement): CalendarVisibleRange | null {
  const pager = root.querySelector<HTMLElement>(".month-view__pager, .time-grid__body-pager");
  if (!pager) return null;

  const bounds = pager.getBoundingClientRect();
  if (bounds.width <= 0) return null;
  const selector = pager.matches(".month-view__pager")
    ? ".month-view__day[data-date]"
    : ".time-grid__day[data-date]";
  const center = bounds.left + bounds.width / 2;
  const visible = [...pager.querySelectorAll<HTMLElement>(selector)].flatMap((element) => {
    const rect = element.getBoundingClientRect();
    const overlap = Math.max(
      0,
      Math.min(rect.right, bounds.right) - Math.max(rect.left, bounds.left),
    );
    const threshold = Math.min(24, rect.width * 0.15);
    return overlap >= threshold && element.dataset.date
      ? [{ date: element.dataset.date, center: rect.left + rect.width / 2 }]
      : [];
  });
  if (!visible.length) return null;

  visible.sort((a, b) => a.date.localeCompare(b.date));
  const reference = visible.reduce((closest, current) =>
    Math.abs(current.center - center) < Math.abs(closest.center - center) ? current : closest,
  );

  return {
    startDate: visible[0].date,
    endDate: visible[visible.length - 1].date,
    referenceDate:
      (pager.matches(".month-view__pager") ? getVisibleMonthReference(pager, bounds) : null) ??
      new Date(`${reference.date}T00:00`),
  };
}

export function isSameCalendarVisibleRange(
  first: CalendarVisibleRange | null,
  second: CalendarVisibleRange | null,
): boolean {
  return (
    first === second ||
    Boolean(
      first &&
      second &&
      first.startDate === second.startDate &&
      first.endDate === second.endDate &&
      getDateKey(first.referenceDate) === getDateKey(second.referenceDate),
    )
  );
}
