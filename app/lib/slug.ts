/**
 * Turn a name into a URL slug: "Kaos Polos (Hitam)" becomes "kaos-polos-hitam".
 * Returns an empty string when the name has no Latin letters or digits.
 */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{Mark}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
