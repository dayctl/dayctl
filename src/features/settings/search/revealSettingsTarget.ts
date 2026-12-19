import { isMotionEnabled } from "../../../shared/motion";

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
  const focusTarget = target.matches("button,a,input,[role='switch'],[role='combobox']")
    ? target
    : (target.querySelector<HTMLElement>("input:checked") ??
      target.querySelector<HTMLElement>("button,a,input,[role='switch'],[role='combobox']") ??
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
