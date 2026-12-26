const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

/** Format whole rupiah, e.g. 150000 as "Rp 150.000" (non-breaking space). */
export function formatRupiah(amount: number): string {
  return rupiah.format(amount);
}
