import { and, eq, isNotNull, ne, notInArray, or, sql } from "drizzle-orm";
import type { Db } from "~/db/client.server";
import { order, voucher } from "~/db/schema";
import type { Tx } from "~/lib/catalog/lock-product.server";
import { formatRupiah } from "~/lib/format";

type VoucherUse = {
  /** As typed by the shopper. */
  code: string;
  subtotal: number;
  /** Lowercase. Without it, the limit per customer is not checked yet. */
  email?: string;
};

export type VoucherResult =
  | { ok: true; voucherId: string; code: string; discount: number }
  /** In Indonesian, for the shopper. */
  | { ok: false; message: string };

/** What a voucher would take off, without using it. */
export async function checkVoucher(
  db: Db,
  use: VoucherUse,
): Promise<VoucherResult> {
  const [found] = await db.select().from(voucher).where(hasCode(use.code));
  return evaluate(db, found, use);
}

/**
 * Use a voucher for an order that the same transaction creates. The voucher
 * stays locked until then, so two shoppers cannot both take its last use.
 */
export async function applyVoucher(
  tx: Tx,
  use: VoucherUse & { email: string },
): Promise<VoucherResult> {
  const [locked] = await tx
    .select()
    .from(voucher)
    .where(hasCode(use.code))
    .for("update");
  const result = await evaluate(tx, locked, use);
  if (result.ok) {
    await tx
      .update(voucher)
      .set({ usedCount: sql`${voucher.usedCount} + 1` })
      .where(eq(voucher.id, result.voucherId));
  }
  return result;
}

const hasCode = (code: string) => eq(voucher.code, code.trim().toUpperCase());

async function evaluate(
  db: Db | Tx,
  found: typeof voucher.$inferSelect | undefined,
  { subtotal, email }: VoucherUse,
): Promise<VoucherResult> {
  if (!found?.isActive) return refuse("Kode voucher tidak ditemukan.");
  const now = new Date();
  if (found.startsAt && now < found.startsAt) {
    return refuse("Voucher ini belum mulai berlaku.");
  }
  if (found.endsAt && now >= found.endsAt) {
    return refuse("Voucher ini sudah berakhir.");
  }
  if (subtotal < found.minSubtotal) {
    return refuse(
      `Voucher ini berlaku untuk belanja minimal ${formatRupiah(found.minSubtotal)}.`,
    );
  }
  if (found.usageLimit !== null && found.usedCount >= found.usageLimit) {
    return refuse("Voucher ini sudah habis dipakai.");
  }
  if (
    found.perCustomerLimit !== null &&
    email !== undefined &&
    (await countUses(db, found.id, email)) >= found.perCustomerLimit
  ) {
    return refuse("Email ini sudah mencapai batas pemakaian voucher ini.");
  }
  return {
    ok: true,
    voucherId: found.id,
    code: found.code,
    discount: discountOf(found, subtotal),
  };
}

function discountOf(
  { type, value, maxDiscount }: typeof voucher.$inferSelect,
  subtotal: number,
): number {
  const discount =
    type === "fixed"
      ? value
      : Math.min(
          Math.floor((subtotal * value) / 100),
          maxDiscount ?? Number.POSITIVE_INFINITY,
        );
  return Math.min(discount, subtotal);
}

/** Uses by one customer, without orders that gave their use back. */
function countUses(db: Db | Tx, voucherId: string, email: string) {
  return db.$count(
    order,
    and(
      eq(order.voucherId, voucherId),
      eq(order.customerEmail, email),
      notInArray(order.status, ["cancelled", "expired"]),
      // An order that was refunded without being sent was cancelled first.
      or(ne(order.status, "refunded"), isNotNull(order.shippedAt)),
    ),
  );
}

function refuse(message: string): VoucherResult {
  return { ok: false, message };
}
