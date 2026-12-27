import type { ButtonVariant, ControlSize } from "./Button";

const variants: Record<ButtonVariant, string> = {
  accent:
    "border-transparent bg-accent text-accent-foreground hover:brightness-[0.96] focus-visible:bg-accent focus-visible:brightness-[0.82] active:brightness-75",
  neutral:
    "border-transparent bg-surface-muted text-primary hover:bg-surface-hover focus-visible:bg-focus-background active:bg-[var(--surface-pressed)]",
  quiet:
    "border-transparent bg-transparent text-primary hover:bg-surface-hover focus-visible:bg-focus-background active:bg-[var(--surface-pressed)]",
  danger:
    "border-transparent bg-danger-subtle text-danger hover:brightness-95 focus-visible:bg-danger focus-visible:text-surface active:brightness-90",
};

const sizes: Record<ControlSize, string> = {
  compact: "min-h-control-compact px-2 text-xs pointer-coarse:min-h-control-touch",
  regular: "min-h-control-regular px-3 text-sm",
  touch: "min-h-control-touch px-4 text-sm",
};

export function buttonClasses(variant: ButtonVariant, size: ControlSize, className?: string) {
  return [
    "ds-pressable inline-flex items-center justify-center gap-2 rounded-control border font-medium whitespace-nowrap select-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
    sizes[size],
    variants[variant],
    className,
  ]
    .filter(Boolean)
    .join(" ");
}
