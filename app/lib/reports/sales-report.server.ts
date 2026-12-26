import {
  and,
  asc,
  type Column,
  desc,
  eq,
  gte,
  inArray,
  type SQL,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import type { Db } from "~/db/client.server";
import {
  category,
  order,
  orderItem,
  payment,
  product,
  productImage,
  productVariant,
  refund,
} from "~/db/schema";
import { describeStart, PERIODS, type Period, splitPeriod } from "./period";

const TOP_PRODUCTS = 5;

/** Reads the URL of the dashboard. An invalid period counts as not set. */
export const reportFilters = z.object({
  period: z.enum(PERIODS).catch(PERIODS[0]),
});

/**
 * Money is counted when it moves: sales are payments received, also for orders
 * that were cancelled later, and refunds are amounts sent back. Products are
 * counted for orders that were paid in the period and are still going ahead.
 */
export async function getSalesReport(
  db: Db,
  period: Period,
  now: Date = new Date(),
) {
  const { unit, starts, since } = splitPeriod(period, now);
  const received = and(eq(payment.status, "paid"), gte(payment.paidAt, since));
  const sentBack = and(
    eq(refund.status, "succeeded"),
    gte(refund.completedAt, since),
  );
  const sold = and(
    gte(order.paidAt, since),
    inArray(order.status, ["paid", "processing", "shipped", "completed"]),
  );

  const [sales, refunds, channels, categories, orders, topProducts] =
    await Promise.all([
      db
        .select({
          start: startOf(unit, payment.paidAt),
          amount: sum(payment.amount),
        })
        .from(payment)
        .where(received)
        .groupBy(sql`1`),
      db
        .select({
          start: startOf(unit, refund.completedAt),
          amount: sum(refund.amount),
        })
        .from(refund)
        .where(sentBack)
        .groupBy(sql`1`),
      db
        .select({ channel: payment.channel, amount: sum(payment.amount) })
        .from(payment)
        .where(received)
        .groupBy(payment.channel)
        .orderBy(desc(sql`2`)),
      db
        .select({
          name: category.name,
          amount: sum(itemTotal),
          units: sum(orderItem.quantity),
        })
        .from(orderItem)
        .innerJoin(order, eq(order.id, orderItem.orderId))
        .leftJoin(productVariant, eq(productVariant.id, orderItem.variantId))
        .leftJoin(product, eq(product.id, productVariant.productId))
        .leftJoin(category, eq(category.id, product.categoryId))
        .where(sold)
        .groupBy(category.name)
        .orderBy(desc(sql`2`)),
      db.$count(order, sold),
      findTopProducts(db, sold),
    ]);

  const salesByStart = new Map(sales.map((row) => [row.start, row.amount]));
  const refundsByStart = new Map(refunds.map((row) => [row.start, row.amount]));
  return {
    totals: {
      sales: total(sales),
      refunds: total(refunds),
      orders,
      units: categories.reduce((units, row) => units + row.units, 0),
    },
    series: starts.map((start) => ({
      start,
      ...describeStart(start, unit),
      sales: salesByStart.get(start) ?? 0,
      refunds: refundsByStart.get(start) ?? 0,
    })),
    channels,
    categories: categories.map(({ name, amount }) => ({ name, amount })),
    topProducts,
  };
}

export type SalesReport = Awaited<ReturnType<typeof getSalesReport>>;

/** Orders keep a copy of the name, for products that were deleted since. */
async function findTopProducts(db: Db, sold: SQL | undefined) {
  const name = sql<string>`coalesce(${product.name}, ${orderItem.productName})`;
  const rows = await db
    .select({
      productId: product.id,
      name,
      category: category.name,
      units: sum(orderItem.quantity),
      revenue: sum(itemTotal),
    })
    .from(orderItem)
    .innerJoin(order, eq(order.id, orderItem.orderId))
    .leftJoin(productVariant, eq(productVariant.id, orderItem.variantId))
    .leftJoin(product, eq(product.id, productVariant.productId))
    .leftJoin(category, eq(category.id, product.categoryId))
    .where(sold)
    .groupBy(product.id, name, category.name)
    .orderBy(desc(sql`4`), desc(sql`5`), asc(sql`2`))
    .limit(TOP_PRODUCTS);

  const ids = rows.flatMap(({ productId }) => productId ?? []);
  const products = await db.query.product.findMany({
    columns: { id: true },
    where: inArray(product.id, ids),
    with: {
      variants: {
        columns: { stock: true },
        where: eq(productVariant.isActive, true),
      },
      images: {
        columns: { r2Key: true },
        orderBy: [asc(productImage.position), asc(productImage.createdAt)],
        limit: 1,
      },
    },
  });
  const byId = new Map(products.map((found) => [found.id, found]));
  return rows.map((row) => {
    const found = byId.get(row.productId ?? "");
    return {
      ...row,
      imageKey: found?.images[0]?.r2Key,
      /** Null when the product was deleted. */
      stock: found
        ? found.variants.reduce((stock, variant) => stock + variant.stock, 0)
        : null,
    };
  });
}

const itemTotal = sql`${orderItem.unitPrice} * ${orderItem.quantity}`;

const sum = (value: SQL | Column) => sql`sum(${value})`.mapWith(Number);

const total = (rows: { amount: number }[]) =>
  rows.reduce((amount, row) => amount + row.amount, 0);

/** The month, day, or hour in WIB, written as `splitPeriod` does. */
const startOf = (unit: "month" | "day" | "hour", column: Column) =>
  sql<string>`to_char(date_trunc(${unit}, ${column} at time zone 'Asia/Jakarta'), 'YYYY-MM-DD"T"HH24:MI')`;
