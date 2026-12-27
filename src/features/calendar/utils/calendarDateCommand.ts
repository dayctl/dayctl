import type { Command } from "../../../app/commands/command.types";
import { calendarDateToLocalDate, getDateKey } from "../../../shared/calendarDate";
import {
  describeDestination,
  getDateSuggestions,
  parseDateExpression,
} from "../../../shared/dateExpression";
import type { DateDestination, DateExpressionContext } from "../../../shared/dateExpression";
import type { TimeFormat } from "../../../shared/formatters";

export interface DateCommandContext extends DateExpressionContext {
  timeFormat: TimeFormat;
}

function encodeDestination({ date, minute }: DateDestination): string {
  return minute === undefined ? getDateKey(date) : `${getDateKey(date)} ${minute}`;
}

export function decodeDestination(value: string): DateDestination {
  const [key, minute] = value.split(" ");

  return {
    date: calendarDateToLocalDate(key),
    ...(minute !== undefined && { minute: Number(minute) }),
  };
}

export function createDateCommand(
  context: DateCommandContext,
  go: (destination: DateDestination) => void,
  check: (destination: DateDestination) => string | null = () => null,
): Command {
  const resolve = (text: string) => {
    const result = parseDateExpression(text, context);

    if (!result.ok) return result;

    const problem = check(result);

    return problem
      ? { ok: false as const, message: problem }
      : {
          ok: true as const,
          value: encodeDestination(result),
          description: describeDestination(result, context.format, context.timeFormat),
        };
  };

  return {
    resolve,
    options: () =>
      getDateSuggestions(context.today).flatMap((input) => {
        const result = resolve(input);

        return result.ok
          ? [
              {
                value: result.value,
                input,
                label: `${input.charAt(0).toUpperCase()}${input.slice(1)}`,
                detail: result.description,
              },
            ]
          : [];
      }),
    execute: (_, argument) => {
      if (argument) go(decodeDestination(argument));
    },
  };
}
