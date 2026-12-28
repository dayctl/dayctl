import { OVERLAP_WEEK } from "../browser/overlapEvents";
import type { FixtureEvent } from "../browser/overlapEvents";

const stamp = (hour: number, minute: number) =>
  `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
const dayOfYear = (offset: number) => {
  const date = new Date(Date.UTC(2026, 0, 1 + offset));

  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
};

const DENSE_JANUARY: FixtureEvent[] = Array.from({ length: 480 }, (_, index) => {
  const hour = 8 + (index % 10);
  const minute = (index % 4) * 15;

  return {
    id: `dense-${index}`,
    title: `Fixture ${index}`,
    day: dayOfYear(index % 28),
    start: stamp(hour, minute),
    end: stamp(hour + 1, minute),
    repeats: index % 5 === 0,
  };
});

const FOLLOWING_DAYS: FixtureEvent[] = Array.from({ length: 300 }, (_, index) => ({
  id: `following-${index}`,
  title: `Following ${index}`,
  day: dayOfYear(28 + index),
  start: stamp(9 + (index % 6), 0),
  end: stamp(10 + (index % 6), 0),
  repeats: index % 7 === 0,
}));

const DENSE_EVENTS: FixtureEvent[] = [...DENSE_JANUARY, ...FOLLOWING_DAYS];
export const FIXTURES = { sparse: OVERLAP_WEEK, dense: DENSE_EVENTS };
