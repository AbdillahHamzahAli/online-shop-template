import { z } from "zod";
import { MAX_INTEGER } from "~/lib/catalog/variants.server";

// `abort` keeps the checks on the whole form from running on invalid fields.

/** Trims, and collapses inner spaces so that they cannot make a difference. */
const text = (max: number, required: string) =>
  z
    .string()
    .transform((value) => value.normalize().replace(/\s+/g, " ").trim())
    .pipe(
      z
        .string()
        .min(1, { error: required, abort: true })
        .max(max, `Use at most ${max} characters.`),
    );

/** 1500 or 1.500, but not 1.5, 1,500, or 1.500,00. */
const WHOLE_NUMBER = /^(\d+|[1-9]\d{0,2}(\.\d{3})+)$/;

const wholeNumber = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .regex(WHOLE_NUMBER, { error: message, abort: true })
    .transform((value) => Number(value.replaceAll(".", "")))
    .pipe(
      z
        .number()
        .min(min, message)
        .max(max, `Enter at most ${max.toLocaleString("id-ID")}.`),
    );

const rupiah = z
  .string()
  .transform((value) => value.trim().replace(/^rp\.?\s*/i, ""))
  .pipe(
    wholeNumber(
      1,
      999_999_999_999,
      "Enter whole rupiah above 0, such as 150000 or 150.000.",
    ),
  );

const stock = wholeNumber(0, MAX_INTEGER, "Enter a whole number, 0 or more.");
const variantId = z.guid();

const variantFields = {
  optionNames: z.array(z.string()).default([]),
  optionValues: z
    .array(text(50, "Enter a value for every option."))
    .default([]),
  sku: text(64, "Enter a SKU."),
  price: rupiah,
  compareAtPrice: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? null : value,
    rupiah.nullable(),
  ),
  weightGrams: wholeNumber(
    1,
    MAX_INTEGER,
    "Enter whole grams above 0, such as 250.",
  ),
  // Browsers leave unchecked checkboxes out of the form.
  isActive: z.literal("on").optional().transform(Boolean),
};

const isAbovePrice = (variant: {
  price: number;
  compareAtPrice: number | null;
}) => variant.compareAtPrice === null || variant.compareAtPrice > variant.price;
const abovePriceError = {
  path: ["compareAtPrice"],
  error: "The strikethrough price must be above the price.",
};

/** Every form on the variants page. */
export const variantActionSchema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("set-options"),
    /** Comma-separated; empty for a product without options. */
    optionNames: z
      .string()
      .transform((value) => (value.trim() === "" ? [] : value.split(",")))
      .pipe(
        z
          .array(text(30, "Enter a name between the commas."))
          .max(5, "Use at most 5 options.")
          .refine(
            (names) =>
              new Set(names.map((name) => name.toLowerCase())).size ===
              names.length,
            "Use each option name only once.",
          ),
      ),
  }),
  z
    .object({ intent: z.literal("create"), ...variantFields, stock })
    .refine(isAbovePrice, abovePriceError),
  z
    .object({ intent: z.literal("update"), variantId, ...variantFields })
    .refine(isAbovePrice, abovePriceError),
  z.object({
    intent: z.literal("adjust-stock"),
    variantId,
    quantity: wholeNumber(1, MAX_INTEGER, "Enter a whole number above 0."),
    direction: z.enum(["add", "remove"]),
  }),
  z.object({ intent: z.literal("delete"), variantId }),
]);
