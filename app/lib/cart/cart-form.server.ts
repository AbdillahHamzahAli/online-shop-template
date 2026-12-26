import { z } from "zod";
import { MAX_INTEGER } from "~/lib/catalog/variants.server";

const quantityMessage = "Enter a quantity of 1 or more.";
const item = {
  variantId: z.guid(),
  quantity: z.coerce
    .number(quantityMessage)
    .int(quantityMessage)
    .min(1, quantityMessage)
    .max(MAX_INTEGER, "The quantity is too high."),
};

/** Every form that changes the cart. */
export const cartActionSchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("add"), ...item }),
  z.object({ intent: z.literal("set-quantity"), ...item }),
  z.object({ intent: z.literal("remove"), variantId: item.variantId }),
]);
