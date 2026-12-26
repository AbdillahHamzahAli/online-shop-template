/** 1500 as "1.500", grouped like `formatRupiah`. The forms accept it back. */
export function formatNumber(value: number): string {
  return value.toLocaleString("id-ID");
}
