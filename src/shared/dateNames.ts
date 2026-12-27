interface DateNames {
  weekdays: ReadonlyMap<string, number>;
  months: ReadonlyMap<string, number>;
}

const cache = new Map<string, DateNames>();

export function normalizeDateWord(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

function addNames(
  target: Map<string, number>,
  locale: string,
  part: "weekday" | "month",
  value: number,
  date: Date,
) {
  const styles: Intl.DateTimeFormatOptions[] = [
    { [part]: "long" },
    { [part]: "short" },
    { day: "numeric", month: "long", weekday: "long" },
  ];

  for (const style of styles) {
    const name = new Intl.DateTimeFormat(locale, { ...style, timeZone: "UTC" })
      .formatToParts(date)
      .find(({ type }) => type === part)?.value;
    const word = name && normalizeDateWord(name).replace(/\.$/, "");

    if (word && !/^\d|\s/.test(word) && !target.has(word)) target.set(word, value);
  }
}

export function getDateNames(locale = "en"): DateNames {
  const cached = cache.get(locale);

  if (cached) return cached;

  const weekdays = new Map<string, number>();
  const months = new Map<string, number>();

  for (const language of new Set(["en", locale])) {
    for (let day = 0; day < 7; day += 1) {
      addNames(weekdays, language, "weekday", day, new Date(Date.UTC(2023, 0, day + 1)));
    }

    for (let month = 0; month < 12; month += 1) {
      addNames(months, language, "month", month + 1, new Date(Date.UTC(2023, month, 1)));
    }
  }

  const names = { weekdays, months };

  cache.set(locale, names);

  return names;
}
