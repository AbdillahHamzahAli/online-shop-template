import { describe, expect, it } from "vitest";
import { chooseOption, firstChoice, optionValues } from "~/lib/catalog/variant-choice";

const make = (Size: string, Color: string, stock = 1) => ({
  options: { Size, Color },
  stock,
});

describe("firstChoice", () => {
  it("prefers a variant in stock", () => {
    const soldOut = make("S", "Red", 0);
    const inStock = make("M", "Red");
    expect(firstChoice([soldOut, inStock])).toBe(inStock);
  });

  it("falls back to the first variant when all are sold out", () => {
    const first = make("S", "Red", 0);
    expect(firstChoice([first, make("M", "Red", 0)])).toBe(first);
  });
});

it("lists each option value once, in variant order", () => {
  const variants = [make("M", "Red"), make("S", "Red"), make("M", "Blue")];
  expect(optionValues(variants, "Size")).toEqual(["M", "S"]);
});

describe("chooseOption", () => {
  it("keeps the other options, even when that combination is sold out", () => {
    const current = make("S", "Blue");
    const target = make("M", "Blue", 0);
    const variants = [current, make("M", "Red"), target];
    expect(chooseOption(variants, current, "Size", "M")).toBe(target);
  });

  it("switches the other option when the combination does not exist", () => {
    const current = make("S", "Blue");
    const inStock = make("M", "Green");
    const variants = [current, make("M", "Red", 0), inStock];
    expect(chooseOption(variants, current, "Size", "M")).toBe(inStock);
  });
});
