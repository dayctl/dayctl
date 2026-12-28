import type { Calendar } from "./calendar.types";

const WRITABLE = ["owner", "writer"];

export function canMoveEventBetween(origin: Calendar, destination: Calendar): boolean {
  if (origin.id === destination.id) return true;
  if (!WRITABLE.includes(destination.accessLevel)) return false;
  if (origin.source === "local") return destination.source === "local";
  return (
    origin.canMoveEvents === true &&
    origin.source === destination.source &&
    origin.accountId === destination.accountId
  );
}
