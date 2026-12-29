import { startTransition, useEffect, useState } from "react";

import { isTextTarget } from "./keyboardTargets";

export function useTextEntry(): boolean {
  const [entering, setEntering] = useState(false);

  useEffect(() => {
    const update = () => startTransition(() => setEntering(isTextTarget(document.activeElement)));

    update();
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);

    return () => {
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
    };
  });

  return entering;
}
