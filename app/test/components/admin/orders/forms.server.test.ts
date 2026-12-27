import { describe, expect, it } from "vitest";
import { orderActionSchema } from "~/components/admin/orders/forms.server";
import { parseForm } from "~/lib/form";

function parse(values: Record<string, string>) {
  const formData = new FormData();
  for (const [name, value] of Object.entries(values)) formData.set(name, value);
  return parseForm(orderActionSchema, formData);
}

const id = "3f2b0c1e-6a0f-4d8a-9a51-0c6f0f0f0f0f";

describe("tracking number", () => {
  it("removes spaces and uses capitals", () => {
    expect(parse({ intent: "ship", trackingNumber: " jx 123 456 " })).toEqual({
      ok: true,
      data: { intent: "ship", trackingNumber: "JX123456" },
    });
  });

  it.each(["", "1234", "ABC/123", "x".repeat(41)])("refuses %j", (value) => {
    expect(parse({ intent: "ship", trackingNumber: value })).toMatchObject({
      ok: false,
      fieldErrors: { trackingNumber: [expect.any(String)] },
    });
  });
});

describe("refund", () => {
  const refund = {
    intent: "refund",
    paymentId: id,
    requestId: id,
    amount: "Rp 150.000",
    reason: " Damaged ",
    method: "bank_transfer",
    bankName: "BCA",
    bankAccountNumber: "123-456 7890",
    bankAccountName: "Budi",
  };

  it("reads a bank transfer", () => {
    expect(parse(refund)).toMatchObject({
      ok: true,
      data: {
        amount: 150_000,
        reason: "Damaged",
        bankAccountNumber: "1234567890",
      },
    });
  });

  it("needs an account for a bank transfer only", () => {
    const { bankName, bankAccountNumber, bankAccountName, ...rest } = refund;
    const incomplete = { ...rest, bankName: "", bankAccountNumber: "abc" };
    expect(parse({ ...incomplete, bankAccountName: "" })).toMatchObject({
      fieldErrors: {
        bankName: [expect.any(String)],
        bankAccountNumber: [expect.any(String)],
        bankAccountName: [expect.any(String)],
      },
    });
    const online = parse({ ...refund, method: "online" });
    expect(online).toMatchObject({ ok: true });
    expect(online).not.toHaveProperty("data.bankAccountNumber");
  });

  it.each(["0", "-5", "1.5", "1,500", "", "abc"])(
    "refuses the amount %j",
    (amount) => {
      expect(parse({ ...refund, amount })).toMatchObject({
        fieldErrors: { amount: [expect.any(String)] },
      });
    },
  );
});

it("refuses an unknown intent", () => {
  expect(parse({ intent: "delete" })).toMatchObject({ ok: false });
});
