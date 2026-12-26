import { z } from "zod";

const required = { error: "This field is required." };

/** Trims, and collapses inner spaces and line breaks. */
const text = (max: number) =>
  z
    .string(required)
    .transform((value) => value.normalize().replace(/\s+/g, " ").trim())
    .pipe(z.string().max(max, `Enter at most ${max} characters.`));

const requiredText = (max: number, message: string) =>
  text(max).pipe(z.string().min(1, message));

const email = z
  .string(required)
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address, for example name@email.com.").max(128));

/** 0812 3456 7890, 62812-3456-7890, or +62 812…, stored as 081234567890. */
const phone = z
  .string(required)
  .transform((value) =>
    value.replace(/[\s().-]/g, "").replace(/^(\+?62|(?=8))/, "0"),
  )
  .pipe(
    z.string().regex(/^08\d{8,11}$/, "Enter a valid mobile number, for example 081234567890."),
  );

const destinationMessage = "Choose a subdistrict from the search results.";
const rateMessage = "Choose a shipping option.";

/** Every form on the checkout page. */
export const checkoutActionSchema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("check-voucher"),
    voucherCode: requiredText(30, "Enter a voucher code."),
    // Only used for the limit per customer, which is checked again later.
    email: email.optional().catch(undefined),
  }),
  z.object({
    intent: z.literal("place-order"),
    /** Made up when the page opened, so that a repeated form is recognized. */
    orderId: z.guid(),
    email,
    recipientName: requiredText(100, "Enter the recipient's name."),
    phone,
    street: requiredText(300, "Enter the full address."),
    destinationId: z.coerce.number(destinationMessage).int().positive(destinationMessage),
    /** The search that found the destination, to find it again. */
    destinationSearch: requiredText(100, destinationMessage),
    /** Courier code and service, e.g. "jne:REG". */
    rate: z
      .string(rateMessage)
      .regex(/^[^:]+:./, rateMessage)
      .transform((value) => {
        const colon = value.indexOf(":");
        return {
          courier: value.slice(0, colon),
          service: value.slice(colon + 1),
        };
      }),
    voucherCode: text(30).optional().transform((code) => code || null),
    note: text(300).optional().transform((note) => note || null),
    /** What the shopper agreed to pay. Without it, they confirm it first. */
    expectedTotal: z.coerce.number().int().catch(-1),
  }),
]);

export type PlaceOrderInput = Omit<
  Extract<z.output<typeof checkoutActionSchema>, { intent: "place-order" }>,
  "intent"
>;
