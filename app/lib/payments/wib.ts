/** WIB is UTC+7 all year; Indonesia has no daylight saving time. */
const OFFSET_MS = 7 * 60 * 60 * 1000;
const timeZone = "Asia/Jakarta";

const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone });
const longDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone,
});
const time = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone,
});

/**
 * For shoppers, e.g. "Sunday, 27 December 2026 at 22:19 WIB". The parts are
 * formatted apart, because browsers and servers join them differently.
 */
export function formatWib(date: Date): string {
  return `${weekday.format(date)}, ${longDate.format(date)} at ${time.format(date)} WIB`;
}

/** The value of a `datetime-local` input, e.g. "2026-12-27T22:19". */
export function toWibInput(date: Date): string {
  return new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 16);
}

/** Read "2026-12-27T22:19" as WIB. Null when it is not a real date and time. */
export function fromWibInput(value: string): Date | null {
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d)(:\d\d)?$/.exec(value);
  if (!match) return null;
  const date = new Date(`${match[1]}${match[2] ?? ":00"}+07:00`);
  // JavaScript turns 31 February into 3 March.
  return !Number.isNaN(date.getTime()) && toWibInput(date) === match[1]
    ? date
    : null;
}

/** Read DOKU's yyyyMMddHHmmss, which is in WIB. */
export function fromDokuDate(value: string): Date | null {
  const match = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/.exec(value);
  if (!match) return null;
  const [, year, month, day, hours, minutes, seconds] = match;
  return fromWibInput(`${year}-${month}-${day}T${hours}:${minutes}:${seconds}`);
}
