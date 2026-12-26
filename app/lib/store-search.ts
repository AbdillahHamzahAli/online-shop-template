/** Values of `urut` in the URL of the product list. The first is the default. */
export const SORT_ORDERS = ["terbaru", "termurah", "termahal"] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

type StoreSearch = {
  q?: string;
  categorySlug?: string;
  sort?: SortOrder;
  page?: number;
};

/** The query string of the product list, without values that are the default. */
export function storeSearch({ q, categorySlug, sort, page }: StoreSearch) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (categorySlug) params.set("kategori", categorySlug);
  if (sort && sort !== SORT_ORDERS[0]) params.set("urut", sort);
  if (page && page > 1) params.set("halaman", String(page));
  return params.toString();
}
