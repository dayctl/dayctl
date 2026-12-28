import * as DialogPrimitive from "@radix-ui/react-dialog";
import type { CSSProperties, ReactNode } from "react";
import type { DialogContentProps } from "@radix-ui/react-dialog";
import { Button } from "./Button";
import { handlePrimaryAction } from "./primaryAction";

export function Dialog({
  children,
  description,
  title,
  icon,
  trigger,
  open,
  onOpenChange,
  wide = false,
  showCloseButton = true,
  onCloseAutoFocus,
}: {
  children: ReactNode;
  description: string;
  title: string;
  icon?: ReactNode;
  trigger?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  wide?: boolean;
  showCloseButton?: boolean;
  onCloseAutoFocus?: DialogContentProps["onCloseAutoFocus"];
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {trigger && (
        <DialogPrimitive.Trigger asChild>
          <Button>{trigger}</Button>
        </DialogPrimitive.Trigger>
      )}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="ds-backdrop-enter fixed inset-0 z-40 bg-overlay" />
        <DialogPrimitive.Content
          style={{ "--dialog-width": wide ? "40rem" : "28rem" } as CSSProperties}
          className="ds-popover ds-overlay-enter fixed left-1/2 top-1/2 z-[41] max-h-[calc(100dvh_-_var(--space-8))] w-[min(calc(100vw_-_var(--space-8)),_var(--dialog-width))] -translate-x-1/2 -translate-y-1/2 overflow-auto p-5"
          onCloseAutoFocus={onCloseAutoFocus}
          onKeyDownCapture={handlePrimaryAction}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {icon}
            <DialogPrimitive.Title className="m-0 min-w-0 text-lg font-semibold leading-tight">
              {title}
            </DialogPrimitive.Title>
          </div>
          <DialogPrimitive.Description className="mb-4 mt-2 empty:mt-0 text-sm text-secondary">
            {description}
          </DialogPrimitive.Description>
          {children}
          {showCloseButton && (
            <div className="flex justify-end">
              <DialogPrimitive.Close asChild>
                <Button>Close</Button>
              </DialogPrimitive.Close>
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
