import type { LucideIcon } from "lucide-react";
import { X } from "lucide-react";

import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { useWeekStart } from "../../../../app/preferences/useWeekStart";
import { DatePicker, IconButton, PropertyRow } from "../../../../design-system/components";
import { formatDayPhrase } from "../../utils/taskDates";
import { INSPECTOR_ROW } from "./inspectorRow";

interface TaskDateRowProps {
  icon: LucideIcon;
  label: string;
  empty: string;
  value: string | null;
  today: string;
  hint?: string;
  overdue?: boolean;
  onChange: (value: string | null) => void;
}

export function TaskDateRow({
  icon,
  label,
  empty,
  value,
  today,
  hint,
  overdue,
  onChange,
}: TaskDateRowProps) {
  const { dateFormat, showWeekNumbers } = usePreferences().preferences;
  const weekStart = useWeekStart();

  return (
    <PropertyRow {...INSPECTOR_ROW} icon={icon} data-hint={hint}>
      <div className="task-inspector__control" data-empty={value === null || undefined}>
        <DatePicker
          value={value ?? ""}
          label={label}
          displayValue={value ? formatDayPhrase(label, value, today) : empty}
          dateFormat={dateFormat}
          weekStart={weekStart}
          showWeekNumbers={showWeekNumbers}
          className={overdue ? "text-danger" : undefined}
          onChange={onChange}
        />
      </div>
      {value && (
        <IconButton
          icon={X}
          size="compact"
          aria-label={`Clear ${label.toLowerCase()} date`}
          onClick={() => onChange(null)}
        />
      )}
    </PropertyRow>
  );
}
