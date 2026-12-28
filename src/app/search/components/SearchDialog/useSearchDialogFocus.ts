import { useRef } from "react";
import type { RefObject } from "react";

export function useSearchDialogFocus(inputRef: RefObject<HTMLInputElement | null>) {
  const openerRef = useRef<HTMLElement | null>(null);
  const transferFocusRef = useRef(false);
  const panelFocusRef = useRef(false);

  function open(event: Event) {
    event.preventDefault();
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
    transfer(false, false);
    inputRef.current?.focus();
  }

  function close(event: Event) {
    event.preventDefault();

    if (transferFocusRef.current) {
      if (panelFocusRef.current) {
        document
          .querySelector<HTMLElement>(".app-shell__page button, #app-sidebar button")
          ?.focus({ preventScroll: true });
      }
      transfer(false, false);
    } else if (openerRef.current?.isConnected) {
      openerRef.current.focus();
    } else {
      document.getElementById("main-content")?.focus({ preventScroll: true });
    }
  }

  function transfer(transferred: boolean, toPanel: boolean) {
    transferFocusRef.current = transferred;
    panelFocusRef.current = transferred && toPanel;
  }

  return { open, close, transfer };
}
