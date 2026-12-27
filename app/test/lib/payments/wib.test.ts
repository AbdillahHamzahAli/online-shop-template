import { expect, it } from "vitest";
import { formatWib, fromDokuDate, fromWibInput, toWibInput } from "~/lib/payments/wib";

const date = new Date("2026-12-27T17:05:00Z");

it("shows a time in WIB, which can be on the next day", () => {
  expect(formatWib(date)).toBe("Monday, 28 December 2026 at 00:05 WIB");
  expect(toWibInput(date)).toBe("2026-12-28T00:05");
});

it("reads times as WIB", () => {
  expect(fromWibInput("2026-12-28T00:05")).toEqual(date);
  expect(fromDokuDate("20261228000500")).toEqual(date);
});

it.each(["", "2026-12-28", "2026-02-31T10:00", "2026-13-01T10:00", "x"])(
  "refuses %j",
  (value) => {
    expect(fromWibInput(value)).toBeNull();
    expect(fromDokuDate(value)).toBeNull();
  },
);
