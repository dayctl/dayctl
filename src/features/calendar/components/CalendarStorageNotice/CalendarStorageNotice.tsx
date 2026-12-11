import { Button } from "../../../../design-system/components";
import type { useCalendarEvents } from "../../../events/hooks/useCalendarEvents";

interface CalendarStorageNoticeProps {
  loadState: ReturnType<typeof useCalendarEvents>["loadState"];
  subscriptionError?: string | null;
  failedSeries?: number;
  onRetry: () => void;
}

export function CalendarStorageNotice({
  loadState,
  subscriptionError,
  failedSeries = 0,
  onRetry,
}: CalendarStorageNoticeProps) {
  if (loadState.status === "ready" && !subscriptionError && failedSeries === 0) {
    return null;
  }

  return (
    <div className="ds-popover absolute bottom-4 left-4 right-24 z-10 flex max-w-sm items-center gap-3 p-3 text-sm">
      {subscriptionError && loadState.status === "ready" ? (
        <>
          <p className="m-0 min-w-0 flex-1 text-secondary" role="status">
            {subscriptionError} Changes may take longer to appear.
          </p>
          <Button type="button" variant="neutral" onClick={onRetry}>
            Refresh
          </Button>
        </>
      ) : loadState.status === "ready" ? (
        <p className="m-0 text-secondary" role="status">
          {failedSeries === 1
            ? "A recurring event could not be shown."
            : `${failedSeries} recurring events could not be shown.`}
        </p>
      ) : loadState.status === "loading" ? (
        <p className="m-0 text-secondary" role="status">
          Loading events…
        </p>
      ) : loadState.status === "failed" ? (
        <>
          <p className="m-0 min-w-0 flex-1" role="alert">
            {loadState.message} Your events were not changed.
          </p>
          <Button type="button" variant="neutral" onClick={onRetry}>
            Try again
          </Button>
        </>
      ) : null}
    </div>
  );
}
