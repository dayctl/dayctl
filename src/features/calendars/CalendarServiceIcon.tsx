import { CalendarDays, FileInput, Rss, Server } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import fastmail from "../../../assets/providers/fastmail.svg?no-inline";
import google from "../../../assets/providers/google-calendar.svg?no-inline";
import icloud from "../../../assets/providers/icloud.svg?no-inline";
import outlook from "../../../assets/providers/microsoft-outlook.svg?no-inline";
import nextcloud from "../../../assets/providers/nextcloud.svg?no-inline";
import radicale from "../../../assets/providers/radicale.svg?no-inline";
import type { SetupServiceId } from "./setup/calendarServices";

type PictogramId = "caldav" | "subscription" | "local" | "import";

const PICTOGRAMS: Readonly<Record<PictogramId, LucideIcon>> = {
  caldav: Server,
  subscription: Rss,
  local: CalendarDays,
  import: FileInput,
};

const ARTWORK: Readonly<
  Record<Exclude<SetupServiceId, PictogramId>, { source: string; regular?: string; both?: string }>
> = {
  google: { source: google },
  outlook: { source: outlook, regular: "p-0.5" },
  icloud: { source: icloud },
  nextcloud: { source: nextcloud },
  fastmail: { source: fastmail, regular: "p-0.5", both: "rounded-full bg-white bg-clip-content" },
  radicale: { source: radicale, regular: "p-px" },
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

  const { source, regular = "", both = "" } = ARTWORK[service];

  return (
    <img
      src={source}
      alt=""
      draggable={false}
      className={`${box} ${size === "regular" ? regular : ""} ${both} shrink-0 object-contain`}
    />
  );
}
