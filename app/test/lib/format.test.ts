import { expect, it } from "vitest";
import { formatRupiah } from "~/lib/format";

it("formats whole rupiah without decimals", () => {
  expect(formatRupiah(1_500_000)).toBe("Rp\u00a01.500.000");
});
