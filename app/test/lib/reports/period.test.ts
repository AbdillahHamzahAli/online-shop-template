import { expect, it } from "vitest";
import { describeStart, splitPeriod } from "~/lib/reports/period";

/** 1 January 2027, 00:30 in WIB, which is still 2026 in UTC. */
const now = new Date("2026-12-31T17:30:00Z");

it("splits into months, days, and hours of WIB", () => {
  const months = splitPeriod("12-months", now);
  expect(months.starts).toHaveLength(12);
  expect(months.starts[0]).toBe("2026-02-01T00:00");
  expect(months.starts[11]).toBe("2027-01-01T00:00");
  expect(months.since).toEqual(new Date("2026-01-31T17:00:00Z"));

  const week = splitPeriod("7-days", now).starts;
  expect([week[0], week[6]]).toEqual(["2026-12-26T00:00", "2027-01-01T00:00"]);

  const hours = splitPeriod("24-hours", now).starts;
  expect([hours[0], hours[23]]).toEqual(["2026-12-31T01:00", "2027-01-01T00:00"]);
});

it("names them", () => {
  expect(describeStart("2026-02-01T00:00", "month")).toEqual({
    name: "February 2026",
    label: "Feb",
  });
  expect(describeStart("2026-12-26T00:00", "day")).toEqual({
    name: "26 December 2026",
    label: "26 Dec",
  });
  expect(describeStart("2026-12-31T01:00", "hour")).toEqual({
    name: "31 Dec 2026, 01:00",
    label: "01:00",
  });
});
