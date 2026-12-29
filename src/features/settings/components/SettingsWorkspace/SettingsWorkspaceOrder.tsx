import { ArrowDown, ArrowUp } from "lucide-react";
import { useRef } from "react";

import { moveItem } from "../../../../app/preferences/sidebarSections";
import { IconButton, Switch } from "../../../../design-system/components";
import type { SettingsSearchId } from "../../search/settingsSearchIds";
import { SettingsField } from "../SettingsField";
import "./SettingsWorkspaceOrder.css";

interface OrderItem {
  id: string;
  label: string;
  visible?: boolean;
}

interface SettingsWorkspaceOrderProps<Item extends OrderItem> {
  id: SettingsSearchId;
  items: readonly Item[];
  onChange: (items: Item[]) => void;
}

export function SettingsWorkspaceOrder<Item extends OrderItem>({
  id,
  items,
  onChange,
}: SettingsWorkspaceOrderProps<Item>) {
  const list = useRef<HTMLUListElement>(null);

  function move(from: number, step: number) {
    const target = from + step;
    if (target < 0 || target >= items.length) return;
    onChange(moveItem(items, from, target));
    requestAnimationFrame(() => {
      const buttons = list.current?.children[target]?.querySelectorAll<HTMLElement>("button");
      const wanted = step < 0 ? buttons?.[0] : buttons?.[1];
      (wanted?.matches(":disabled") ? (step < 0 ? buttons?.[1] : buttons?.[0]) : wanted)?.focus();
    });
  }

  return (
    <SettingsField id={id} stacked>
      <ul ref={list} className="settings-order">
        {items.map((item, index) => (
          <li key={item.id} className="settings-order__item">
            <span className="settings-order__label">{item.label}</span>
            <IconButton
              icon={ArrowUp}
              size="compact"
              aria-label={`Move ${item.label} up`}
              disabled={index === 0}
              onClick={() => move(index, -1)}
            />
            <IconButton
              icon={ArrowDown}
              size="compact"
              aria-label={`Move ${item.label} down`}
              disabled={index === items.length - 1}
              onClick={() => move(index, 1)}
            />
            {item.visible !== undefined && (
              <Switch
                aria-label={`Show ${item.label}`}
                checked={item.visible}
                onCheckedChange={(visible) =>
                  onChange(
                    items.map((other) => (other.id === item.id ? { ...other, visible } : other)),
                  )
                }
              />
            )}
          </li>
        ))}
      </ul>
    </SettingsField>
  );
}
