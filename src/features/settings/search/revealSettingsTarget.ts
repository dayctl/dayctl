import { isMotionEnabled } from "../../../shared/motion";

const CONTROL = "button,a,input:not([aria-hidden]),[role='switch'],[role='combobox']";

export function revealSettingsTarget(target: HTMLElement): () => void {
  target.closest("details")?.setAttribute("open", "");
  const scroller = target.closest<HTMLElement>(".settings-panel__body");
  if (scroller && typeof scroller.scrollTo === "function") {
    const offset =
      target.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top -
      scroller.clientHeight / 2;
    scroller.scrollTo({
      top: scroller.scrollTop + offset,
      behavior: isMotionEnabled() ? "smooth" : "auto",
    });
  }
  target.classList.add("settings-search-target");
  const focusTarget = target.matches(CONTROL)
    ? target
    : (target.querySelector<HTMLElement>("input:checked:not([aria-hidden])") ??
      target.querySelector<HTMLElement>(CONTROL) ??
      target);
  const hadTabIndex = focusTarget.hasAttribute("tabindex");
  if (!hadTabIndex) focusTarget.setAttribute("tabindex", "-1");
  focusTarget.focus({ preventScroll: true });
  const timeout = window.setTimeout(() => {
    target.classList.remove("settings-search-target");
    if (!hadTabIndex) focusTarget.removeAttribute("tabindex");
  }, 1400);
  return () => window.clearTimeout(timeout);
}
