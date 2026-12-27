import { Settings } from "lucide-react";

import { IconButton } from "../../design-system/components";
import { formatLocalDate } from "../../shared/dateFormat";
import type { DateFormat } from "../../shared/dateFormat";
import { WEEKDAYS } from "../../shared/weekdays";

const BRAND_SHAPE =
  "M6841 9090 c519 -52 934 -211 1324 -509 577 -441 935 -1209 935 -2005 0 -295 -41 -570 -156 -1051 -75 -313 -140 -641 -159 -810 -18 -155 -34 -520 -35 -775 -1 -490 -82 -890 -250 -1237 -283 -585 -785 -993 -1418 -1152 -250 -63 -347 -72 -917 -81 -738 -12 -869 -28 -1524 -184 -462 -111 -663 -139 -996 -140 -251 -1 -328 6 -560 51 -250 47 -562 170 -785 308 -592 368 -1006 984 -1124 1676 -31 180 -39 308 -33 548 8 331 32 489 152 1000 155 662 184 898 185 1467 0 572 73 952 254 1329 324 675 919 1103 1693 1220 159 23 414 35 789 35 474 0 711 25 1109 115 83 19 238 54 346 79 285 64 507 101 734 119 95 8 341 6 436 -3z";

interface AgendaDateProps {
  date: Date;
  dateFormat: DateFormat;
  onOpenSettings: () => void;
}

export function AgendaDate({ date, dateFormat, onOpenSettings }: AgendaDateProps) {
  return (
    <header className="agenda__header">
      <span className="agenda__badge" aria-hidden="true">
        <svg viewBox="110 110 804 804" focusable="false">
          <path transform="translate(0 1024) scale(.1 -.1)" d={BRAND_SHAPE} />
        </svg>
        <span>{date.getDate()}</span>
      </span>
      <h1 className="agenda__date">
        {WEEKDAYS[(date.getDay() + 6) % 7].long} <span>{formatLocalDate(date, dateFormat)}</span>
      </h1>
      <IconButton
        icon={Settings}
        size="compact"
        aria-label="Settings"
        title="Settings"
        onClick={onOpenSettings}
      />
    </header>
  );
}
