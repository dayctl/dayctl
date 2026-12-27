import { X } from "lucide-react";
import type { ReactNode } from "react";

import { IconButton } from "./IconButton";

import "./Snackbar.css";

interface SnackbarProps {
  label: string;
  title: string;
  detail?: string;
  urgent?: boolean;
  onClose?: () => void;
  children?: ReactNode;
}

export function Snackbar({
  label,
  title,
  detail,
  urgent = false,
  onClose,
  children,
}: SnackbarProps) {
  return (
    <aside className="ds-snackbar ds-popover" aria-label={label}>
      <div className="ds-snackbar__text">
        <p className="ds-snackbar__title" role={urgent ? "alert" : "status"}>
          {title}
        </p>
        {detail && <p className="ds-snackbar__detail">{detail}</p>}
      </div>
      <div className="ds-snackbar__actions">
        {children}
        {onClose && (
          <IconButton
            icon={X}
            aria-label="Dismiss"
            title="Dismiss"
            size="compact"
            onClick={onClose}
          />
        )}
      </div>
    </aside>
  );
}
