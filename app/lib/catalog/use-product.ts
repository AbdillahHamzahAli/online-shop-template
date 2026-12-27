import { useOutletContext } from "react-router";
import type { product } from "~/db/schema";

export type AdminProduct = typeof product.$inferSelect;

/**
 * The product shown by `routes/admin/products/product.tsx`. Only works in its
 * child routes. It is reloaded after every action on the page.
 */
export function useProduct(): AdminProduct {
  return useOutletContext<AdminProduct>();
}
