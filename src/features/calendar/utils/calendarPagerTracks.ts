export const PAGER_STRUCTURE_CHANGE = "calendar:pagerstructurechange";
export const PAGER_SETTLE = "calendar:pagersettle";
export const PAGER_TRACK_CHANGE = "calendar:pagertrackchange";

export interface PagerTrackChange {
  track: HTMLElement;
  added: boolean;
}

export function getPagerTracks(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>("[data-pager-track]"));
}

export function setPageVisibility(page: HTMLElement, visible: boolean) {
  const hidden = !visible;

  if (page.inert !== hidden) {
    page.inert = hidden;
  }

  if (page.hasAttribute("inert") !== hidden) {
    page.toggleAttribute("inert", hidden);
  }

  if (page.hasAttribute("aria-hidden") !== hidden) {
    if (hidden) page.setAttribute("aria-hidden", "true");
    else page.removeAttribute("aria-hidden");
  }

  const value = String(visible);

  if (page.dataset.pagerVisible !== value) {
    page.dataset.pagerVisible = value;
  }
}

export function createCalendarPagerTracks(
  root: HTMLElement,
  onResize: (previous: number, width: number) => void,
) {
  let tracks = getPagerTracks(root);
  let pageWidth = 0;

  function measurePageWidth() {
    pageWidth = (tracks[0]?.clientWidth ?? 0) / 3 || root.clientWidth;
  }

  function handleResize() {
    const previous = pageWidth;

    measurePageWidth();
    if (previous > 0 && pageWidth > 0 && previous !== pageWidth) onResize(previous, pageWidth);
  }

  const resizeObserver =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(handleResize);

  function observeTracks() {
    resizeObserver?.disconnect();
    resizeObserver?.observe(root);
    for (const track of tracks) resizeObserver?.observe(track);
    measurePageWidth();
  }

  function updateTrack(event: Event) {
    const change = (event as CustomEvent<PagerTrackChange>).detail;
    if (!change || tracks.includes(change.track) === change.added) return;

    if (change.added) tracks.push(change.track);
    else tracks = tracks.filter((track) => track !== change.track);

    observeTracks();
  }

  observeTracks();
  root.addEventListener(PAGER_TRACK_CHANGE, updateTrack);

  return {
    getPageWidth() {
      if (!resizeObserver || pageWidth <= 0) measurePageWidth();
      return pageWidth;
    },
    getColumnCount() {
      const page = root.querySelector<HTMLElement>("[data-pager-current]");

      return Number(page?.dataset.pagerColumns) || 0;
    },
    hasDayColumns() {
      const { pagerColumns, pagerDayCount } =
        root.querySelector<HTMLElement>("[data-pager-current]")?.dataset ?? {};

      return pagerColumns !== undefined && pagerColumns === pagerDayCount;
    },
    reveal(direction: -1 | 1) {
      for (const track of tracks) {
        const page = track.querySelector("[data-pager-current]");
        const next = direction === 1 ? page?.nextElementSibling : page?.previousElementSibling;
        if (next instanceof HTMLElement) setPageVisibility(next, true);
      }
    },
    settle() {
      for (const track of tracks) track.dispatchEvent(new Event(PAGER_SETTLE, { bubbles: true }));
    },
    getPosition() {
      return tracks[0] ? new DOMMatrixReadOnly(getComputedStyle(tracks[0]).transform).m41 : 0;
    },
    place(x: number, duration = 0) {
      for (const track of tracks) {
        track.style.transition = duration
          ? `transform ${duration}ms cubic-bezier(0.2, 0.8, 0.2, 1)`
          : "";
        track.style.transform = x ? `translate3d(${x}px, 0, 0)` : "";
      }

      root.dispatchEvent(new Event("calendar:viewportchange", { bubbles: true }));
    },
    dispose() {
      root.removeEventListener(PAGER_TRACK_CHANGE, updateTrack);
      resizeObserver?.disconnect();
    },
  };
}

export function dispatchPagerTrackChange(root: HTMLElement, track: HTMLElement, added: boolean) {
  root.dispatchEvent(
    new CustomEvent<PagerTrackChange>(PAGER_TRACK_CHANGE, {
      bubbles: true,
      detail: { track, added },
    }),
  );
}
