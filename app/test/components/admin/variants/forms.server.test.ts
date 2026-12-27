import { describe, expect, it } from "vitest";
import { variantActionSchema } from "~/components/admin/variants/forms.server";
import { parseForm } from "~/lib/form";

const id = "0b6f5a3e-5a0e-4b39-9d0c-6a4a1f1d2c3b";

function submit(fields: Record<string, string | string[]>) {
  const formData = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const v of [value].flat()) formData.append(name, v);
  }
  return parseForm(variantActionSchema, formData);
}

const variant = {
  intent: "create",
  sku: "KAOS-1",
  price: "150000",
  compareAtPrice: "",
  weightGrams: "250",
  stock: "0",
};

describe("variant form", () => {
  it("parses a product without options", () => {
    expect(submit({ ...variant, sku: "  KAOS  1 ", isActive: "on" })).toEqual({
      ok: true,
      data: {
        intent: "create",
        optionNames: [],
        optionValues: [],
        sku: "KAOS 1",
        price: 150_000,
        compareAtPrice: null,
        weightGrams: 250,
        stock: 0,
        isActive: true,
      },
    });
  });

  it("reads a missing checkbox as inactive", () => {
    expect(submit(variant)).toMatchObject({ data: { isActive: false } });
  });

  it("trims option values and requires each one", () => {
    const names = { "optionNames[]": ["Size", "Color"] };
    expect(
      submit({ ...variant, ...names, "optionValues[]": [" M ", "Dark  blue"] }),
    ).toMatchObject({ data: { optionValues: ["M", "Dark blue"] } });
    expect(
      submit({ ...variant, ...names, "optionValues[]": ["M", " "] }),
    ).toMatchObject({ fieldErrors: { optionValues: [expect.any(String)] } });
  });

  it.each([
    ["150000", 150_000],
    ["150.000", 150_000],
    ["1.500.000", 1_500_000],
    ["Rp 150.000", 150_000],
    ["Rp\u00a0150.000", 150_000],
    ["rp150000", 150_000],
    [" 500 ", 500],
  ])("accepts the price %j", (price, expected) => {
    expect(submit({ ...variant, price })).toMatchObject({
      ok: true,
      data: { price: expected },
    });
  });

  it.each([
    "",
    "0",
    "-5",
    "150,000",
    "150.000,00",
    "150.00",
    "1.5",
    "0.500",
    "1500.000",
    "150 000",
    "150rb",
    "1e5",
    "0x10",
    "1000000000000",
    "9".repeat(400),
  ])("rejects the price %j", (price) => {
    expect(submit({ ...variant, price })).toMatchObject({
      ok: false,
      fieldErrors: { price: [expect.any(String)] },
    });
  });

  it("requires a strikethrough price above the price", () => {
    expect(submit({ ...variant, compareAtPrice: "150.001" })).toMatchObject({
      data: { compareAtPrice: 150_001 },
    });
    for (const compareAtPrice of ["150.000", "149.999", "abc"]) {
      expect(submit({ ...variant, compareAtPrice })).toMatchObject({
        ok: false,
        fieldErrors: { compareAtPrice: [expect.any(String)] },
      });
    }
  });

  it("does not blame the strikethrough price for an invalid price", () => {
    const result = submit({
      ...variant,
      price: "abc",
      compareAtPrice: "200.000",
    });
    expect(result).toEqual({
      ok: false,
      fieldErrors: { price: [expect.any(String)] },
    });
  });

  it("limits weight and stock to whole numbers the database can hold", () => {
    expect(
      submit({ ...variant, weightGrams: "1.500", stock: "2.147.483.647" }),
    ).toMatchObject({
      data: { weightGrams: 1500, stock: 2_147_483_647 },
    });
    expect(
      submit({ ...variant, weightGrams: "0", stock: "2147483648" }),
    ).toMatchObject({
      fieldErrors: {
        weightGrams: [expect.any(String)],
        stock: [expect.any(String)],
      },
    });
    expect(
      submit({ ...variant, weightGrams: "1.5", stock: "-1" }),
    ).toMatchObject({
      fieldErrors: {
        weightGrams: [expect.any(String)],
        stock: [expect.any(String)],
      },
    });
  });
});

describe("option names form", () => {
  it.each([
    ["", []],
    ["  ", []],
    ["Size", ["Size"]],
    [" Size ,  Main  color", ["Size", "Main color"]],
  ])("parses %j", (optionNames, expected) => {
    expect(submit({ intent: "set-options", optionNames })).toMatchObject({
      ok: true,
      data: { optionNames: expected },
    });
  });

  it.each(["Size,", ",", "Size, ,Color", "Size, size", "A,B,C,D,E,F"])(
    "rejects %j",
    (optionNames) => {
      expect(submit({ intent: "set-options", optionNames })).toMatchObject({
        ok: false,
        fieldErrors: {
          optionNames: expect.arrayContaining([expect.any(String)]),
        },
      });
    },
  );
});

it("accepts only a positive quantity for a stock change", () => {
  const change = { intent: "adjust-stock", variantId: id, direction: "remove" };
  expect(submit({ ...change, quantity: "1.000" })).toMatchObject({
    data: { quantity: 1000, direction: "remove" },
  });
  for (const quantity of ["", "0", "-5", "1.5"]) {
    expect(submit({ ...change, quantity })).toMatchObject({
      fieldErrors: { quantity: [expect.any(String)] },
    });
  }
});

it("rejects an unknown form", () => {
  expect(submit({ intent: "none" })).toMatchObject({ ok: false });
});
