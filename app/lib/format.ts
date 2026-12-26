const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

/** Format a whole number the Indonesian way, e.g. 1500 as "1.500". */
export function formatNumber(value: number): string {
  return value.toLocaleString("id-ID");
}

/** Format whole rupiah, e.g. 150000 as "Rp 150.000" (non-breaking space). */
export function formatRupiah(amount: number): string {
  return rupiah.format(amount);
}
