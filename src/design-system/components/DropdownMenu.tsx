import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactElement } from "react";
import { Fragment } from "react";
import { Button } from "./Button";
import { IconButton } from "./IconButton";

export interface DropdownMenuItem {
  id?: string;
  label: string;
  onSelect?: () => void;
  disabled?: boolean;
  separatorBefore?: boolean;
  destructive?: boolean;
  selected?: boolean;
  items?: DropdownMenuItem[];
}

const ITEM_CLASS = "ds-menu-item pointer-coarse:min-h-control-touch";
const SURFACE_CLASS =
  "ds-popover ds-overlay-enter z-30 max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-40 max-w-72 overflow-y-auto p-1 text-sm";

function DropdownMenuEntry({ item }: { item: DropdownMenuItem }) {
  const className = `${ITEM_CLASS} ${item.destructive ? "text-danger" : "text-primary"}`;

  if (item.items) {
    return (
      <DropdownMenuPrimitive.Sub>
        <DropdownMenuPrimitive.SubTrigger className={className} disabled={item.disabled}>
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          <ChevronRight className="size-icon-sm shrink-0 text-secondary" aria-hidden="true" />
        </DropdownMenuPrimitive.SubTrigger>
        <DropdownMenuPrimitive.Portal>
          <DropdownMenuPrimitive.SubContent
            className={SURFACE_CLASS}
            sideOffset={2}
            collisionPadding={8}
          >
            <DropdownMenuEntries items={item.items} />
          </DropdownMenuPrimitive.SubContent>
        </DropdownMenuPrimitive.Portal>
      </DropdownMenuPrimitive.Sub>
    );
  }

  if (item.selected !== undefined) {
    return (
      <DropdownMenuPrimitive.CheckboxItem
        className={className}
        checked={item.selected}
        disabled={item.disabled}
        onSelect={item.onSelect}
      >
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
        {item.selected && <Check className="size-icon-sm shrink-0" aria-hidden="true" />}
      </DropdownMenuPrimitive.CheckboxItem>
    );
  }

  return (
    <DropdownMenuPrimitive.Item
      className={className}
      disabled={item.disabled}
      onSelect={item.onSelect}
    >
      {item.label}
    </DropdownMenuPrimitive.Item>
  );
}

function DropdownMenuEntries({ items }: { items: DropdownMenuItem[] }) {
  return items.map((item) => (
    <Fragment key={item.id ?? item.label}>
      {item.separatorBefore && <DropdownMenuPrimitive.Separator className="my-1 h-px bg-border" />}
      <DropdownMenuEntry item={item} />
    </Fragment>
  ));
}

type DropdownMenuProps = {
  items: DropdownMenuItem[];
  disabled?: boolean;
  triggerClassName?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
} & (
  | { label: string; icon?: never; triggerAriaLabel?: never; trigger?: never }
  | { label?: never; icon: LucideIcon; triggerAriaLabel: string; trigger?: never }
  | { label?: never; icon?: never; triggerAriaLabel?: never; trigger: ReactElement }
);

export function DropdownMenu(props: DropdownMenuProps) {
  const { items } = props;
  return (
    <DropdownMenuPrimitive.Root open={props.open} onOpenChange={props.onOpenChange}>
      <DropdownMenuPrimitive.Trigger asChild>
        {props.trigger ? (
          props.trigger
        ) : props.icon ? (
          <IconButton
            icon={props.icon}
            aria-label={props.triggerAriaLabel}
            size="compact"
            disabled={props.disabled}
            className={props.triggerClassName}
          />
        ) : (
          <Button className={`gap-2 ${props.triggerClassName ?? ""}`} disabled={props.disabled}>
            {props.label}
            <ChevronDown className="size-icon-md" aria-hidden="true" />
          </Button>
        )}
      </DropdownMenuPrimitive.Trigger>
      <DropdownMenuPrimitive.Portal>
        <DropdownMenuPrimitive.Content
          className={SURFACE_CLASS}
          sideOffset={4}
          collisionPadding={8}
          onCloseAutoFocus={(event) => {
            props.onCloseAutoFocus?.(event);
            if (document.activeElement !== document.body) event.preventDefault();
          }}
        >
          <DropdownMenuEntries items={items} />
        </DropdownMenuPrimitive.Content>
      </DropdownMenuPrimitive.Portal>
    </DropdownMenuPrimitive.Root>
  );
}
