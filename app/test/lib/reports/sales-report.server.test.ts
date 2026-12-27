import { eq } from "drizzle-orm";
import { beforeEach, expect, it } from "vitest";
import type { Db } from "~/db/client.server";
import {
  category,
  order,
  payment,
  product,
  productVariant,
  refund,
} from "~/db/schema";
import { getSalesReport, reportFilters } from "~/lib/reports/sales-report.server";
import { createTestDb } from "~/test/db.server";
import { createTestOrder } from "~/test/orders.server";

const now = new Date("2026-12-27T05:00:00Z");
/** Still 26 December in UTC, but the 27th in WIB. */
const thisMorning = new Date("2026-12-26T18:00:00Z");
const lastMonth = new Date("2026-11-10T05:00:00Z");

let db: Db;
let count = 0;

beforeEach(async () => {
  db = await createTestDb();
});

/** Two units of 100,000 and shipping of 20,000, so 220,000 in total. */
async function addPaidOrder(
  paidAt: Date,
  status: typeof order.$inferInsert.status = "paid",
  channel = "VIRTUAL_ACCOUNT_BCA",
) {
  const created = await createTestOrder(db, { status, paidAt });
  const [paid] = await db
    .insert(payment)
    .values({
      orderId: created.order.id,
      invoiceNumber: `INV${++count}`,
      requestId: `request-${count}`,
      amount: created.order.total,
      status: "paid",
      channel,
      paidAt,
    })
    .returning();
  return { ...created, payment: paid };
}

it("is empty without orders", async () => {
  await createTestOrder(db);
  const report = await getSalesReport(db, "12-months", now);
  expect(report).toMatchObject({
    totals: { sales: 0, refunds: 0, orders: 0, units: 0 },
    channels: [],
    categories: [],
    topProducts: [],
  });
  expect(report.series).toHaveLength(12);
});

it("counts money on the day in WIB, and only in the period", async () => {
  await addPaidOrder(thisMorning);
  await addPaidOrder(lastMonth, "completed", "QRIS");

  const week = await getSalesReport(db, "7-days", now);
  expect(week.totals).toEqual({ sales: 220_000, refunds: 0, orders: 1, units: 2 });
  expect(week.series.at(-1)).toMatchObject({
    name: "27 December 2026",
    sales: 220_000,
  });
  expect(week.channels).toEqual([
    { channel: "VIRTUAL_ACCOUNT_BCA", amount: 220_000 },
  ]);

  const year = await getSalesReport(db, "12-months", now);
  expect(year.series.slice(-2).map(({ sales }) => sales)).toEqual([
    220_000, 220_000,
  ]);
  const day = await getSalesReport(db, "24-hours", now);
  expect(day.series.find(({ sales }) => sales > 0)?.name).toBe(
    "27 Dec 2026, 01:00",
  );
});

it("shows refunds next to the sale, without counting the products", async () => {
  const cancelled = await addPaidOrder(lastMonth, "refunded");
  const values = { method: "online", reason: "Damaged" } as const;
  await db.insert(refund).values([
    {
      ...values,
      paymentId: cancelled.payment.id,
      requestId: "sent",
      amount: 200_000,
      status: "succeeded",
      completedAt: thisMorning,
    },
    {
      ...values,
      paymentId: cancelled.payment.id,
      requestId: "waiting",
      amount: 20_000,
    },
  ]);
  const report = await getSalesReport(db, "12-months", now);
  expect(report.totals).toEqual({
    sales: 220_000,
    refunds: 200_000,
    orders: 0,
    units: 0,
  });
  expect(report.series.slice(-2)).toMatchObject([
    { sales: 220_000, refunds: 0 },
    { sales: 0, refunds: 200_000 },
  ]);
  expect(report.topProducts).toEqual([]);
});

it("ranks products and categories, also deleted ones", async () => {
  const [mouse] = await db
    .insert(category)
    .values({ name: "Mouse", slug: "mouse" })
    .returning();
  const kept = await addPaidOrder(thisMorning);
  await db
    .update(product)
    .set({ name: "Renamed", categoryId: mouse.id })
    .where(eq(product.id, kept.variant.productId));
  const deleted = await addPaidOrder(thisMorning);
  await db
    .delete(productVariant)
    .where(eq(productVariant.id, deleted.variant.id));

  const report = await getSalesReport(db, "30-days", now);
  expect(report.topProducts).toEqual([
    {
      productId: kept.variant.productId,
      name: "Renamed",
      category: "Mouse",
      units: 2,
      revenue: 200_000,
      stock: 8,
      imageKey: undefined,
    },
    {
      productId: null,
      name: "Test product",
      category: null,
      units: 2,
      revenue: 200_000,
      stock: null,
      imageKey: undefined,
    },
  ]);
  expect(report.categories).toHaveLength(2);
  expect(report.categories).toContainEqual({ name: "Mouse", amount: 200_000 });
});

it("ignores an unknown period", () => {
  expect(reportFilters.parse({ period: "x" })).toEqual({ period: "12-months" });
  expect(reportFilters.parse({ period: "7-days" })).toEqual({ period: "7-days" });
});
