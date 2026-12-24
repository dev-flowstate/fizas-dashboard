import { addDays, addMonths } from "../../shared/time";

export type RangeKey = "today" | "yesterday" | "7d" | "30d" | "month" | "last_month" | "year" | "all" | "custom";
export type Range = { key: RangeKey; from: string; to: string };

export const RANGE_LABEL: Record<RangeKey, string> = {
  today: "Today", yesterday: "Yesterday", "7d": "Last 7 days", "30d": "Last 30 days", month: "This month", last_month: "Last month", year: "This year", all: "All time", custom: "Custom dates",
};

/** Turns a preset into real days. `from` is "all" for all time, which the analytics endpoint understands. */
export function rangeOf(key: Exclude<RangeKey, "custom">, today: string): Range {
  const month = `${today.slice(0, 7)}-01`;
  const days: Record<typeof key, [string, string]> = {
    today: [today, today],
    yesterday: [addDays(today, -1), addDays(today, -1)],
    "7d": [addDays(today, -6), today],
    "30d": [addDays(today, -29), today],
    month: [month, today],
    last_month: [addMonths(month, -1), addDays(month, -1)],
    year: [`${today.slice(0, 4)}-01-01`, today],
    all: ["all", today],
  };
  return { key, from: days[key][0], to: days[key][1] };
}
