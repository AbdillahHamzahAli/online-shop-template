import { z } from "zod";

// `abort` keeps later checks from running on a field that is already invalid.
const text = (max: number, required: string) =>
  z
    .string()
    .transform((value) => value.replace(/\s+/g, " ").trim())
    .pipe(
      z
        .string()
        .min(1, { error: required, abort: true })
        .max(max, `Use at most ${max} characters.`),
    );

const trackingNumber = z
  .string()
  .transform((value) => value.replace(/\s+/g, "").toUpperCase())
  .pipe(
    z
      .string()
      .regex(
        /^[A-Z0-9-]{5,40}$/,
        "Enter 5 to 40 letters and digits, as on the receipt.",
      ),
  );

/** 150000, 150.000, or Rp 150.000. */
const rupiah = z
  .string()
  .transform((value) => value.trim().replace(/^rp\.?\s*/i, ""))
  .pipe(
    z
      .string()
      .regex(/^(\d{1,12}|[1-9]\d{0,2}(\.\d{3}){1,3})$/, {
        error: "Enter whole rupiah, such as 150000 or 150.000.",
        abort: true,
      })
      .transform((value) => Number(value.replaceAll(".", "")))
      .pipe(z.number().min(1, "Enter an amount above 0.")),
  );

const refundFields = {
  intent: z.literal("refund"),
  paymentId: z.guid(),
  requestId: z.guid(),
  amount: rupiah,
  reason: text(200, "Enter a reason."),
};

/** Every form on the page of an order. */
export const orderActionSchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("process") }),
  z.object({ intent: z.literal("ship"), trackingNumber }),
  z.object({ intent: z.literal("correct-tracking"), trackingNumber }),
  z.object({ intent: z.literal("complete") }),
  z.object({ intent: z.literal("cancel") }),
  z.discriminatedUnion("method", [
    z.object({ ...refundFields, method: z.literal("online") }),
    z.object({
      ...refundFields,
      method: z.literal("bank_transfer"),
      bankName: text(50, "Enter the bank."),
      bankAccountNumber: z
        .string()
        .transform((value) => value.replace(/[\s.-]/g, ""))
        .pipe(
          z.string().regex(/^\d{5,20}$/, "Enter the 5 to 20 digits."),
        ),
      bankAccountName: text(100, "Enter the account holder."),
    }),
  ]),
  z.object({
    intent: z.literal("complete-refund"),
    refundId: z.guid(),
    reference: text(100, "Enter the reference number."),
  }),
  z.object({ intent: z.literal("fail-refund"), refundId: z.guid() }),
]);
