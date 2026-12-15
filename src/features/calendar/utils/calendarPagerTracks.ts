export const PAGER_STRUCTURE_CHANGE = "calendar:pagerstructurechange";
export const PAGER_TRACK_CHANGE = "calendar:pagertrackchange";

export interface PagerTrackChange {
  track: HTMLElement;
  added: boolean;
}

export function getPagerTracks(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>("[data-pager-track]"));
}

export function createCalendarPagerTracks(root: HTMLElement) {
  let tracks = getPagerTracks(root);
  let pageWidth = 0;

  function measurePageWidth() {
    pageWidth = (tracks[0]?.clientWidth ?? 0) / 3 || root.clientWidth;
  }

  const resizeObserver =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measurePageWidth);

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
