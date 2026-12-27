import { and, desc, eq, exists, notExists, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "~/db/client.server";
import { order, voucher } from "~/db/schema";
import type { ActionResult } from "~/lib/form";
import { fromWibInput } from "~/lib/payments/wib";
import { isUniqueViolation } from "~/lib/server/db-errors.server";
import { describeChanges, logEvent } from "~/lib/server/log.server";
import { onCommit, transact } from "~/lib/server/transaction.server";

// `abort` keeps the checks on the whole form from running on invalid fields.

/** 1500 or 1.500, but not 1.5, 1,500, or 1.500,00. */
const WHOLE_NUMBER = /^(\d+|[1-9]\d{0,2}(\.\d{3})+)$/;
const MAX_RUPIAH = 999_999_999_999;
const MAX_USES = 1_000_000;

const wholeNumber = (min: number, max: number, message: string) =>
  z
    .string()
    .transform((value) => value.trim().replace(/^rp\.?\s*/i, ""))
    .pipe(z.string().regex(WHOLE_NUMBER, { error: message, abort: true }))
    .transform((value) => Number(value.replaceAll(".", "")))
    .pipe(
      z
        .number()
        .min(min, { error: message, abort: true })
        .max(max, {
          error: `Enter at most ${max.toLocaleString("id-ID")}.`,
          abort: true,
        }),
    );

/** Null when the field is empty or left out. */
const optional = <S extends z.ZodType>(schema: S) =>
  z.preprocess(
    (value) =>
      value === undefined || (typeof value === "string" && !value.trim())
        ? null
        : value,
    schema.nullable(),
  );

const rupiah = wholeNumber(
  1,
  MAX_RUPIAH,
  "Enter whole rupiah above 0, such as 50000 or 50.000.",
);
const uses = wholeNumber(1, MAX_USES, "Enter a whole number above 0.");
const wibTime = z.string().transform((value, context) => {
  const date = fromWibInput(value);
  if (date) return date;
  context.addIssue({
    code: "custom",
    message: "Enter a date and a time.",
    continue: false,
  });
  return z.NEVER;
});

export const voucherForm = z
  .object({
    code: z
      .string()
      .transform((value) => value.trim().toUpperCase())
      .pipe(
        z
          .string()
          .min(1, { error: "Enter a code.", abort: true })
          .max(30, "Use at most 30 characters.")
          .regex(/^[A-Z0-9]*$/, "Use only letters and digits, without spaces."),
      ),
    type: z.enum(["percentage", "fixed"], "Choose a type."),
    value: wholeNumber(1, MAX_RUPIAH, "Enter a whole number above 0."),
    maxDiscount: optional(rupiah),
    minSubtotal: optional(rupiah).transform((amount) => amount ?? 0),
    startsAt: optional(wibTime),
    endsAt: optional(wibTime),
    usageLimit: optional(uses),
    perCustomerLimit: optional(uses),
  })
  .refine(({ type, value }) => type === "fixed" || value <= 100, {
    path: ["value"],
    error: "Enter a percentage from 1 to 100.",
  })
  .refine(({ startsAt, endsAt }) => !startsAt || !endsAt || endsAt > startsAt, {
    path: ["endsAt"],
    error: "The end must be after the start.",
  })
  .transform((input) => ({
    ...input,
    // A cap only makes sense for a percentage.
    maxDiscount: input.type === "percentage" ? input.maxDiscount : null,
  }));
export type VoucherInput = z.output<typeof voucherForm>;

export type VoucherStatus =
  | "active"
  | "scheduled"
  | "ended"
  | "usedUp"
  | "inactive";

type Voucher = typeof voucher.$inferSelect;

/** Why shoppers can or cannot use a voucher at this moment. */
export function voucherStatus(
  {
    isActive,
    startsAt,
    endsAt,
    usageLimit,
    usedCount,
  }: Pick<
    Voucher,
    "isActive" | "startsAt" | "endsAt" | "usageLimit" | "usedCount"
  >,
  now = new Date(),
): VoucherStatus {
  if (!isActive) return "inactive";
  if (endsAt && endsAt <= now) return "ended";
  if (usageLimit !== null && usedCount >= usageLimit) return "usedUp";
  if (startsAt && startsAt > now) return "scheduled";
  return "active";
}

/** Orders that used the voucher, including expired and cancelled ones. */
const ordersWithVoucher = (db: Db) =>
  db
    .select({ id: order.id })
    .from(order)
    .where(eq(order.voucherId, voucher.id));

export async function listVouchers(db: Db) {
  const rows = await db
    .select({
      voucher,
      hasOrders: exists(ordersWithVoucher(db)) as SQL<boolean>,
    })
    .from(voucher)
    .orderBy(desc(voucher.createdAt), desc(voucher.id));
  return rows.map((row) => ({
    ...row.voucher,
    hasOrders: row.hasOrders,
    status: voucherStatus(row.voucher),
  }));
}

export type VoucherListItem = Awaited<ReturnType<typeof listVouchers>>[number];

const missing: ActionResult = {
  ok: false,
  formError: "This voucher no longer exists.",
};

export async function createVoucher(
  db: Db,
  input: VoucherInput,
): Promise<ActionResult> {
  try {
    await db.insert(voucher).values(input);
    logEvent("A voucher was created", {
      voucherCode: input.code,
      type: input.type,
      value: input.value,
    });
  } catch (error) {
    return codeTaken(error);
  }
  return { ok: true, message: "Voucher created" };
}

/** Orders keep the code and discount they were placed with. */
export async function updateVoucher(
  db: Db,
  voucherId: string,
  input: VoucherInput,
): Promise<ActionResult> {
  try {
    return await transact(db, async (tx): Promise<ActionResult> => {
      // Locked, so no checkout can use the voucher between check and update.
      const [current] = await tx
        .select()
        .from(voucher)
        .where(eq(voucher.id, voucherId))
        .for("update");
      if (!current) return missing;
      const { usedCount } = current;
      if (input.usageLimit !== null && input.usageLimit < usedCount) {
        return {
          ok: false,
          fieldErrors: {
            usageLimit: [`Already used ${usedCount} times. Enter at least that.`],
          },
        };
      }
      await tx.update(voucher).set(input).where(eq(voucher.id, voucherId));
      onCommit(tx, () =>
        logEvent("A voucher was changed", {
          voucherCode: input.code,
          changes: describeChanges(current, input),
        }),
      );
      return { ok: true, message: "Voucher saved" };
    });
  } catch (error) {
    return codeTaken(error);
  }
}

export async function setVoucherActive(
  db: Db,
  voucherId: string,
  isActive: boolean,
): Promise<ActionResult> {
  const updated = await db
    .update(voucher)
    .set({ isActive })
    .where(eq(voucher.id, voucherId))
    .returning({ code: voucher.code });
  if (updated.length === 0) return missing;
  logEvent("A voucher was switched on or off", {
    voucherCode: updated[0].code,
    isActive,
  });
  return {
    ok: true,
    message: isActive ? "Voucher activated" : "Voucher deactivated",
  };
}

/** Only for vouchers that no order ever used. */
export async function deleteVoucher(
  db: Db,
  voucherId: string,
): Promise<ActionResult> {
  // One statement: a checkout that is using the voucher right now holds its row
  // and raises `used_count`, which is then checked again.
  const [deleted] = await db
    .delete(voucher)
    .where(
      and(
        eq(voucher.id, voucherId),
        eq(voucher.usedCount, 0),
        notExists(ordersWithVoucher(db)),
      ),
    )
    .returning({ code: voucher.code });
  if (deleted) logEvent("A voucher was deleted", { voucherCode: deleted.code });
  const [kept] = await db
    .select({ id: voucher.id })
    .from(voucher)
    .where(eq(voucher.id, voucherId));
  return kept
    ? {
        ok: false,
        formError: "An order used this voucher. Deactivate it instead.",
      }
    : { ok: true, message: "Voucher deleted" };
}

/** Rethrows any error other than a duplicate code. */
function codeTaken(error: unknown): ActionResult {
  if (!isUniqueViolation(error, "voucher_code_unique")) throw error;
  return {
    ok: false,
    fieldErrors: { code: ["Another voucher already uses this code."] },
  };
}
