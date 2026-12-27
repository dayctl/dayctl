import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import type { ReactElement } from "react";

interface TooltipProps {
  children: ReactElement;
  content: string;
  shortcut?: string;
  side?: "top" | "right" | "bottom" | "left";
}

export function Tooltip({ children, content, shortcut, side = "top" }: TooltipProps) {
  return (
    <TooltipPrimitive.Provider delayDuration={350}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>

        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            className="ds-overlay-enter z-30 flex max-w-64 items-center gap-3 rounded-md bg-neutral-800 px-2 py-1.5 text-xs leading-none text-white shadow-md dark:bg-neutral-200 dark:text-neutral-900"
            side={side}
            sideOffset={6}
            collisionPadding={8}
          >
            <span>{content}</span>

            {shortcut && <kbd className="font-sans text-xs opacity-70">{shortcut}</kbd>}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}
