import { fromWibInput, toWibInput } from "~/lib/payments/wib";

/** Values of `period` in the URL of the dashboard. */
export const PERIODS = ["12-months", "30-days", "7-days", "24-hours"] as const;
export type Period = (typeof PERIODS)[number];

export const periodLabels: Record<Period, string> = {
  "12-months": "12 months",
  "30-days": "30 days",
  "7-days": "7 days",
  "24-hours": "24 hours",
};

type Unit = "month" | "day" | "hour";

const steps: Record<Period, { unit: Unit; count: number }> = {
  "12-months": { unit: "month", count: 12 },
  "30-days": { unit: "day", count: 30 },
  "7-days": { unit: "day", count: 7 },
  "24-hours": { unit: "hour", count: 24 },
};

/**
 * Splits a period into months, days, or hours in WIB, oldest first. The last one
 * is still going on. Each is named by its first minute, e.g. "2026-12-27T00:00".
 */
export function splitPeriod(period: Period, now: Date) {
  const { unit, count } = steps[period];
  const [year, month, day, hour] = toWibInput(now).split(/\D/).map(Number);
  const starts = Array.from({ length: count }, (_, i) => {
    const back = count - 1 - i;
    const time = {
      month: Date.UTC(year, month - 1 - back),
      day: Date.UTC(year, month - 1, day - back),
      hour: Date.UTC(year, month - 1, day, hour - back),
    }[unit];
    return new Date(time).toISOString().slice(0, 16);
  });
  return { unit, starts, since: fromWibInput(starts[0])! };
}

const format = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
const names: Record<Unit, Intl.DateTimeFormat> = {
  month: format({ month: "long", year: "numeric" }),
  day: format({ day: "numeric", month: "long", year: "numeric" }),
  hour: format({ dateStyle: "medium", timeStyle: "short" }),
};
const labels: Record<Unit, Intl.DateTimeFormat> = {
  month: format({ month: "short" }),
  day: format({ day: "numeric", month: "short" }),
  hour: format({ timeStyle: "short" }),
};

/** E.g. "27 December 2026", with "27 Dec" as the label below a chart. */
export function describeStart(start: string, unit: Unit) {
  const date = new Date(`${start}Z`);
  return { name: names[unit].format(date), label: labels[unit].format(date) };
}
