import { expect, it } from "vitest";
import { slugify } from "~/lib/catalog/slug";

it.each([
  ["Kaos Polos (Hitam)", "kaos-polos-hitam"],
  ["  Café  Crème 2-in-1! ", "cafe-creme-2-in-1"],
  ["Tas & Dompet", "tas-dompet"],
  ["!!!", ""],
])("slugify(%j) is %j", (name, slug) => {
  expect(slugify(name)).toBe(slug);
});
