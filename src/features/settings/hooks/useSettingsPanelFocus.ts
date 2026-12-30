import { useEffect, useLayoutEffect } from "react";
import type { RefObject } from "react";

const CONTROLS =
  ".settings-panel__body :is(button, a[href], input:not([aria-hidden]), summary):not(:disabled)";

export function focusFirstControl(content: HTMLElement | null) {
  const controls = [...(content?.querySelectorAll<HTMLElement>(CONTROLS) ?? [])];
  controls.find((control) => control.tabIndex >= 0 && !control.closest("[inert]"))?.focus();
}

export function useSettingsPanelFocus(
  navigationRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLElement | null>,
  detailOpen: boolean,
) {
  useEffect(() => {
    const opener = document.activeElement;
    const navigation = navigationRef.current;
    if (!navigation?.closest(".settings-panel")?.contains(opener)) {
      navigation
        ?.querySelector<HTMLElement>('[aria-current="page"]')
        ?.focus({ preventScroll: true, focusVisible: false });
    }

    return () => {
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, [navigationRef]);

  useLayoutEffect(() => {
    const navigation = navigationRef.current;
    const content = contentRef.current;
    if (!navigation || !content) return;
    if (detailOpen && getComputedStyle(navigation).display === "none") {
      content.querySelector<HTMLButtonElement>(".settings-panel__back")?.focus();
    } else if (!detailOpen && getComputedStyle(content).display === "none") {
      navigation.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus();
    }
  }, [contentRef, detailOpen, navigationRef]);
}
