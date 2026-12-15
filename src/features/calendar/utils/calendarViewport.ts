import { addDays, calendarDateToLocalDate, getDateKey } from "../../../shared/calendarDate";

export interface CalendarVisibleRange {
  startDate: string;
  endDate: string;
  referenceDate: Date;
}

interface VisiblePage {
  start: string;
  end: string;
  centerDate: string;
  centerDistance: number;
  pageOverlap: number;
  current: boolean;
  month: string | null;
}

function visiblePage(page: HTMLElement, bounds: DOMRect, center: number): VisiblePage | null {
  const firstDate = page.dataset.pagerFirstDate;
  const dayCount = Number(page.dataset.pagerDayCount);
  const columnCount = Number(page.dataset.pagerColumns);
  const monthView = page.closest(".month-view__pager") !== null;
  if (!firstDate || dayCount <= 0 || columnCount <= 0) return null;

  const pageBounds = page.getBoundingClientRect();
  const pageOverlap = Math.max(
    0,
    Math.min(pageBounds.right, bounds.right) - Math.max(pageBounds.left, bounds.left),
  );

  if (monthView) {
    if (pageOverlap < Math.min(24, pageBounds.width * 0.15)) return null;
    const first = calendarDateToLocalDate(firstDate);

    return {
      start: firstDate,
      end: getDateKey(addDays(first, dayCount - 1)),
      centerDate: firstDate,
      centerDistance: Math.abs(pageBounds.left + pageBounds.width / 2 - center),
      pageOverlap,
      current: page.hasAttribute("data-pager-current"),
      month: page.dataset.pagerDate ?? null,
    };
  }

  const firstCell = page.querySelector<HTMLElement>(".time-grid__day[data-date]");

  if (!firstCell) return null;

  const cellBounds = firstCell.getBoundingClientRect();
  const cellWidth = cellBounds.width;
  if (cellWidth <= 0) return null;

  const threshold = Math.min(24, cellWidth * 0.15);
  const firstIndex = Math.max(
    0,
    Math.ceil((bounds.left + threshold - cellBounds.left - cellWidth) / cellWidth),
  );
  const lastIndex = Math.min(
    dayCount - 1,
    Math.floor((bounds.right - threshold - cellBounds.left) / cellWidth),
  );
  if (firstIndex > lastIndex) return null;

  const dates = calendarDateToLocalDate(firstDate);
  const centerIndex = Math.max(
    firstIndex,
    Math.min(lastIndex, Math.round((center - cellBounds.left - cellWidth / 2) / cellWidth)),
  );
  const centerDate = getDateKey(addDays(dates, centerIndex));

  return {
    start: getDateKey(addDays(dates, firstIndex)),
    end: getDateKey(addDays(dates, lastIndex)),
    centerDate,
    centerDistance: Math.abs(cellBounds.left + (centerIndex + 0.5) * cellWidth - center),
    pageOverlap,
    current: page.hasAttribute("data-pager-current"),
    month: monthView ? (page.dataset.pagerDate ?? null) : null,
  };
}

export function getCalendarVisibleRange(root: HTMLElement): CalendarVisibleRange | null {
  const pager = root.querySelector<HTMLElement>(".month-view__pager, .time-grid__body-pager");
  if (!pager) return null;

  const bounds = pager.getBoundingClientRect();
  if (bounds.width <= 0) return null;

  const center = bounds.left + bounds.width / 2;
  const visible = [...pager.querySelectorAll<HTMLElement>("[data-pager-page]")]
    .map((page) => visiblePage(page, bounds, center))
    .filter((page): page is VisiblePage => page !== null);
  if (!visible.length) return null;

  const dates = visible.flatMap((page) => [page.start, page.end]).sort();
  const timedReference = visible.reduce((closest, page) =>
    page.centerDistance < closest.centerDistance ? page : closest,
  );
  const monthReference = visible
    .filter((page) => page.month !== null)
    .reduce<VisiblePage | null>((largest, page) => {
      if (
        !largest ||
        page.pageOverlap > largest.pageOverlap ||
        (page.pageOverlap === largest.pageOverlap && page.current)
      ) {
        return page;
      }
      return largest;
    }, null);

  return {
    startDate: dates[0],
    endDate: dates[dates.length - 1],
    referenceDate: calendarDateToLocalDate(monthReference?.month ?? timedReference.centerDate),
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
