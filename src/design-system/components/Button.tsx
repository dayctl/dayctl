import type { ButtonHTMLAttributes } from "react";
import { buttonClasses } from "./buttonStyles";
import { usePrimaryActionHint } from "./primaryAction";

export type ButtonVariant = "accent" | "neutral" | "quiet" | "danger";
export type ControlSize = "compact" | "regular" | "touch";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ControlSize;
  primary?: boolean;
}

export function Button({
  children,
  className,
  size = "regular",
  type = "button",
  variant = "neutral",
  primary = false,
  disabled,
  ...props
}: ButtonProps) {
  const hint = usePrimaryActionHint();

  return (
    <button
      {...props}
      className={buttonClasses(variant, size, className)}
      type={type}
      disabled={disabled}
      data-primary={primary || undefined}
      aria-keyshortcuts={primary ? "Meta+Enter Control+Enter" : props["aria-keyshortcuts"]}
    >
      {children}
      {primary && hint && !disabled && props["aria-busy"] !== true && (
        <kbd
          className="ml-1.5 font-mono text-xs font-normal opacity-60 pointer-coarse:hidden"
          aria-hidden="true"
        >
          {hint}
        </kbd>
      )}
    </button>
  );
}
