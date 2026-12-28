import { CalendarDays, Server } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import google from "../../../assets/providers/google-calendar.svg?no-inline";
import type { SetupServiceId } from "./setup/calendarServices";

type PictogramId = "caldav" | "local";

const PICTOGRAMS: Readonly<Record<PictogramId, LucideIcon>> = {
  caldav: Server,
  local: CalendarDays,
};

const ARTWORK: Readonly<Record<Exclude<SetupServiceId, PictogramId>, { source: string }>> = {
  google: { source: google },
};

const SIZES = {
  small: { box: "size-4", symbol: "size-icon-sm" },
  regular: { box: "size-6", symbol: "size-icon-lg" },
};

function isPictogram(service: SetupServiceId): service is PictogramId {
  return service in PICTOGRAMS;
}

interface CalendarServiceIconProps {
  service: SetupServiceId;
  size?: keyof typeof SIZES;
}

export function CalendarServiceIcon({ service, size = "regular" }: CalendarServiceIconProps) {
  const { box, symbol } = SIZES[size];

  if (isPictogram(service)) {
    const Pictogram = PICTOGRAMS[service];

    return (
      <span
        className={`${box} grid shrink-0 place-items-center text-secondary group-hover:text-primary`}
        aria-hidden="true"
      >
        <Pictogram className={symbol} />
      </span>
    );
  }

  const { source } = ARTWORK[service];

  return <img src={source} alt="" draggable={false} className={`${box} shrink-0 object-contain`} />;
}
