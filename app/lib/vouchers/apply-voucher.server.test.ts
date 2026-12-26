import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "~/db/client.server";
import { voucher } from "~/db/schema";
import { createTestDb } from "~/test/db.server";
import { createTestOrder } from "~/test/orders.server";
import { applyVoucher, checkVoucher } from "./apply-voucher.server";

const HOUR = 60 * 60 * 1000;
const email = "buyer@example.test";
let db: Db;
let count = 0;

beforeAll(async () => {
  db = await createTestDb();
});

async function addVoucher(values: Partial<typeof voucher.$inferInsert> = {}) {
  const [row] = await db
    .insert(voucher)
    .values({ code: `CODE${++count}`, type: "fixed", value: 10_000, ...values })
    .returning();
  return row;
}

const refused = (message: RegExp) => ({
  ok: false,
  message: expect.stringMatching(message),
});

describe("the discount", () => {
  it.each([
    ["a fixed amount", { value: 10_000 }, 10_000],
    ["a fixed amount above the subtotal", { value: 900_000 }, 150_555],
    ["a percentage, rounded down", { type: "percentage", value: 10 }, 15_055],
    [
      "a percentage with a cap",
      { type: "percentage", value: 50, maxDiscount: 20_000 },
      20_000,
    ],
    ["everything", { type: "percentage", value: 100 }, 150_555],
  ] as const)("is %s", async (_, values, discount) => {
    const { code } = await addVoucher(values);
    expect(await checkVoucher(db, { code, subtotal: 150_555 })).toMatchObject({
      ok: true,
      discount,
    });
  });
});

describe("a voucher", () => {
  it("is found in any spelling", async () => {
    const { id, code } = await addVoucher();
    const typed = ` ${code.toLowerCase()} `;
    expect(await checkVoucher(db, { code: typed, subtotal: 50_000 })).toEqual({
      ok: true,
      voucherId: id,
      code,
      discount: 10_000,
    });
  });

  it.each([
    ["inactive", { isActive: false }, /tidak ditemukan/],
    ["not valid yet", { startsAt: new Date(Date.now() + HOUR) }, /belum mulai/],
    ["over", { endsAt: new Date(Date.now() - HOUR) }, /sudah berakhir/],
    ["used up", { usageLimit: 3, usedCount: 3 }, /sudah habis/],
    ["for larger orders", { minSubtotal: 50_001 }, /minimal Rp\s50\.001/],
  ])("is refused when %s", async (_, values, message) => {
    const { code } = await addVoucher(values);
    expect(await checkVoucher(db, { code, subtotal: 50_000 })).toEqual(
      refused(message),
    );
  });

  it("is refused when it does not exist", async () => {
    expect(await checkVoucher(db, { code: "NOPE", subtotal: 1 })).toEqual(
      refused(/tidak ditemukan/),
    );
  });

  it("is accepted at the exact minimum subtotal", async () => {
    const { code } = await addVoucher({ minSubtotal: 50_000 });
    expect(await checkVoucher(db, { code, subtotal: 50_000 })).toMatchObject({
      ok: true,
    });
  });
});

describe("the limit per customer", () => {
  const cases = [
    ["pending_payment", null, false],
    ["completed", new Date(), false],
    ["refunded", new Date(), false],
    ["cancelled", null, true],
    ["expired", null, true],
    // Cancelled before it was refunded, so the use was given back.
    ["refunded", null, true],
  ] as const;
  it.each(cases)(
    "with an order that is %s, shipped at %s, allows another: %s",
    async (status, shippedAt, ok) => {
      const { id, code } = await addVoucher({ perCustomerLimit: 1 });
      await createTestOrder(db, { voucherId: id, status, shippedAt });
      const use = { code, subtotal: 50_000 };
      expect(await checkVoucher(db, { ...use, email })).toMatchObject({ ok });
      expect(
        await checkVoucher(db, { ...use, email: "other@example.test" }),
      ).toMatchObject({ ok: true });
    },
  );
});

it("counts a use only when the voucher is applied, and never past the limit", async () => {
  const { id, code } = await addVoucher({ usageLimit: 1 });
  const use = { code, subtotal: 50_000, email };
  const apply = () => db.transaction((tx) => applyVoucher(tx, use));
  await checkVoucher(db, use);
  const results = await Promise.all([apply(), apply()]);
  expect(results.filter(({ ok }) => ok)).toHaveLength(1);
  const [row] = await db.select().from(voucher).where(eq(voucher.id, id));
  expect(row.usedCount).toBe(1);
});
