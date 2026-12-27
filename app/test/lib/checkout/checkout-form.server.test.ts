import { expect, it } from "vitest";
import { checkoutActionSchema } from "~/lib/checkout/checkout-form.server";
import { parseForm } from "~/lib/form";

const valid = {
  intent: "place-order",
  orderId: "3f1c2f0e-6f0a-4c55-9d53-0f6f0b6f8a11",
  email: " Budi@Example.TEST ",
  recipientName: "  Budi   Santoso ",
  phone: "+62 812-3456-7890",
  street: "Jl. Contoh No. 1\nRT 02",
  destinationId: "2",
  destinationSearch: "kemang",
  rate: "jne:CTC:YES",
  voucherCode: " ",
  note: "",
  expectedTotal: "220000",
};

function parse(values: Record<string, string>) {
  const formData = new FormData();
  for (const [name, value] of Object.entries(values)) formData.set(name, value);
  return parseForm(checkoutActionSchema, formData);
}

it("cleans up what shoppers type", () => {
  expect(parse(valid)).toEqual({
    ok: true,
    data: {
      ...valid,
      email: "budi@example.test",
      recipientName: "Budi Santoso",
      phone: "081234567890",
      street: "Jl. Contoh No. 1 RT 02",
      destinationId: 2,
      rate: { courier: "jne", service: "CTC:YES" },
      voucherCode: null,
      note: null,
      expectedTotal: 220_000,
    },
  });
});

it.each(["081234567890", "81234567890", "6281234567890", "(0812) 3456.7890"])(
  "accepts the phone number %s",
  (phone) => {
    expect(parse({ ...valid, phone })).toMatchObject({
      data: { phone: "081234567890" },
    });
  },
);

it.each(["0211234567", "0812345", "08123456789012", "abc"])(
  "refuses the phone number %s",
  (phone) => {
    expect(parse({ ...valid, phone })).toMatchObject({
      ok: false,
      fieldErrors: { phone: [expect.stringMatching(/mobile number/)] },
    });
  },
);

it("explains every empty field", () => {
  const { intent, orderId } = valid;
  expect(parse({ intent, orderId })).toEqual({
    ok: false,
    formError: undefined,
    fieldErrors: {
      email: ["This field is required."],
      recipientName: ["This field is required."],
      phone: ["This field is required."],
      street: ["This field is required."],
      destinationId: ["Choose a subdistrict from the search results."],
      destinationSearch: ["This field is required."],
      rate: ["Choose a shipping option."],
    },
  });
});
