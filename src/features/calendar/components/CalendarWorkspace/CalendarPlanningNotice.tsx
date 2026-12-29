import { useTimeFormat } from "../../../../app/preferences/useTimeFormat";
import { Button, Snackbar } from "../../../../design-system/components";
import { getDateKey } from "../../../../shared/calendarDate";
import { formatBlockTimes, formatLongDay } from "../../../tasks/utils/taskDates";
import type { CalendarPlanning } from "../../hooks/useCalendarPlanning";

export function CalendarPlanningNotice({ planning }: { planning: CalendarPlanning }) {
  const format = useTimeFormat();
  const { preview } = planning;

  return (
    <Snackbar
      label="Place task"
      title={planning.title}
      detail={
        preview
          ? `${formatLongDay(getDateKey(new Date(preview.startsAt)))}, ${formatBlockTimes(preview, format)}`
          : "Choose a day"
      }
      onClose={planning.cancel}
    >
      <Button size="compact" onClick={planning.confirm}>
        Place here
      </Button>
    </Snackbar>
  );
}
