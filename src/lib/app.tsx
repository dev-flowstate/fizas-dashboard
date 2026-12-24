import { useSuspenseQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { formatMoney } from "../../shared/money";
import { localDay, utcToLocal } from "../../shared/time";
import type { Bootstrap } from "../../shared/types";
import { apiQuery } from "./api";

const show = (iso: string, tz: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, ...options }).format(new Date(iso));

/** Business settings plus the formatters that depend on them. Use these for every amount and date on screen. */
export function useApp() {
  const { data } = useSuspenseQuery(apiQuery<Bootstrap>("/bootstrap"));
  return useMemo(() => {
    const { currency, timezone: tz } = data.settings;
    return {
      ...data,
      activeMethods: data.methods.filter((m) => m.is_active),
      activeCategories: data.categories.filter((m) => m.is_active),
      money: (minor: number) => formatMoney(minor, currency),
      /** 25 Dec 2026 */
      date: (iso: string) => show(iso, tz, { day: "numeric", month: "short", year: "numeric" }),
      /** 2:30 pm */
      time: (iso: string) => show(iso, tz, { hour: "numeric", minute: "2-digit", hour12: true }),
      /** 25 Dec 2026, 2:30 pm */
      dateTime: (iso: string) => show(iso, tz, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }),
      /** Today as YYYY-MM-DD in the business timezone. */
      today: () => localDay(new Date().toISOString(), tz),
      /** Now, for a datetime-local input. */
      nowLocal: () => utcToLocal(new Date().toISOString(), tz),
      tz,
    };
  }, [data]);
}
export type AppInfo = ReturnType<typeof useApp>;
