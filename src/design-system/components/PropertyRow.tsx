import type { LucideIcon } from "lucide-react";
import type { ComponentPropsWithRef } from "react";

interface PropertyRowProps extends ComponentPropsWithRef<"div"> {
  icon: LucideIcon;
  label?: string;
}

export function PropertyRow({
  icon: Icon,
  label,
  children,
  className = "",
  ...props
}: PropertyRowProps) {
  return (
    <div
      {...props}
      className={`${className} grid min-h-control-regular min-w-0 grid-cols-[16px_minmax(0,1fr)] items-center gap-2 text-sm`}
    >
      <Icon className="size-icon-md text-secondary" aria-hidden="true" />
      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 break-words">
        {label && <span className="sr-only">{label}</span>}
        {children}
      </div>
    </div>
  );
}
