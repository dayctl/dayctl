import * as Popover from "@radix-ui/react-popover";
import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

import { formatTimeValue } from "./timeValue";
import type { TimePickerFormat } from "./timeValue";

interface TimePickerContentProps {
  id: string;
  inputRef: RefObject<HTMLInputElement | null>;
  options: readonly string[];
  value: string;
  activeTime: string;
  label: string;
  format: TimePickerFormat;
  onSelect: (value: string) => void;
}

export function TimePickerContent({
  id,
  inputRef,
  options,
  value,
  activeTime,
  label,
  format,
  onSelect,
}: TimePickerContentProps) {
  const activeRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    let secondFrame = 0;

    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        activeRef.current?.scrollIntoView?.({
          block: "nearest",
          inline: "nearest",
        });
      });
    });

    return () => {
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
    };
  }, [activeTime]);

  return (
    <Popover.Portal>
      <Popover.Content
        id={id}
        role="listbox"
        align="start"
        sideOffset={4}
        collisionPadding={8}
        aria-label={`${label} picker`}
        className="ds-popover ds-overlay-enter z-50 p-1"
        data-keyboard-ignore
        onOpenAutoFocus={(event) => {
          event.preventDefault();

          const content = event.currentTarget as HTMLElement;

          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              content.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView?.({
                block: "center",
                inline: "nearest",
              });
            });
          });
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (event.target === inputRef.current) {
            event.preventDefault();
          }
        }}
      >
        <div className="flex max-h-[min(18rem,calc(var(--radix-popover-content-available-height)-8px))] min-w-[4.75rem] flex-col overflow-y-auto overscroll-contain [scrollbar-width:thin]">
          {options.map((option) => (
            <div
              key={option}
              id={`${id}-${option}`}
              ref={option === activeTime ? activeRef : undefined}
              role="option"
              aria-selected={option === value}
              data-active={option === activeTime}
              className="flex min-h-8 shrink-0 cursor-pointer items-center rounded-control px-3 text-sm tabular-nums text-primary hover:bg-surface-hover aria-selected:font-medium data-[active=true]:bg-surface-hover pointer-coarse:min-h-control-touch"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onSelect(option)}
            >
              {formatTimeValue(option, format)}
            </div>
          ))}
        </div>
      </Popover.Content>
    </Popover.Portal>
  );
}
