import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "~/db/client.server";
import { voucher } from "~/db/schema";
import { parseForm } from "~/lib/form";
import { moveOrder } from "~/lib/orders/move-order.server";
import {
  createVoucher,
  deleteVoucher,
  listVouchers,
  setVoucherActive,
  updateVoucher,
  voucherForm,
  type VoucherInput,
  voucherStatus,
} from "~/lib/vouchers/manage-vouchers.server";
import { createTestDb } from "~/test/db.server";
import { createTestOrder } from "~/test/orders.server";

let db: Db;

beforeAll(async () => {
  db = await createTestDb();
});

function parse(values: Record<string, string>) {
  const formData = new FormData();
  const form = { code: "HEMAT", type: "fixed", value: "5000", ...values };
  for (const [name, value] of Object.entries(form)) formData.set(name, value);
  return parseForm(voucherForm, formData);
}

function input(values: Record<string, string>): VoucherInput {
  const form = parse(values);
  if (!form.ok) throw new Error(JSON.stringify(form));
  return form.data;
}

async function add(values: Partial<typeof voucher.$inferInsert> = {}) {
  const [row] = await db
    .insert(voucher)
    .values({
      code: crypto.randomUUID().replaceAll("-", "").slice(0, 20).toUpperCase(),
      type: "fixed",
      value: 5000,
      ...values,
    })
    .returning();
  return row;
}

async function find(id: string) {
  return (await listVouchers(db)).find((row) => row.id === id);
}

describe("voucherForm", () => {
  it("reads a complete form", () => {
    expect(
      input({
        code: " hemat10 ",
        type: "percentage",
        value: "10",
        maxDiscount: "Rp 50.000",
        minSubtotal: "100000",
        startsAt: "2026-12-28T00:00",
        endsAt: "2026-12-31T23:59",
        usageLimit: "1.000",
        perCustomerLimit: "1",
      }),
    ).toEqual({
      code: "HEMAT10",
      type: "percentage",
      value: 10,
      maxDiscount: 50_000,
      minSubtotal: 100_000,
      startsAt: new Date("2026-12-27T17:00:00Z"),
      endsAt: new Date("2026-12-31T16:59:00Z"),
      usageLimit: 1000,
      perCustomerLimit: 1,
    });
  });

  it("takes empty fields as no limit", () => {
    const empty = { maxDiscount: "", minSubtotal: " ", startsAt: "", endsAt: "" };
    expect(input({ ...empty, usageLimit: "" })).toMatchObject({
      maxDiscount: null,
      minSubtotal: 0,
      startsAt: null,
      endsAt: null,
      usageLimit: null,
      perCustomerLimit: null,
    });
  });

  it("drops the cap of a fixed discount", () => {
    expect(input({ maxDiscount: "1000" }).maxDiscount).toBeNull();
  });

  it.each([
    [{ code: "" }, "code"],
    [{ code: "SAVE 10" }, "code"],
    [{ code: "A".repeat(31) }, "code"],
    [{ type: "free" }, "type"],
    [{ value: "0" }, "value"],
    [{ value: "1,5" }, "value"],
    [{ type: "percentage", value: "101" }, "value"],
    [{ startsAt: "tomorrow" }, "startsAt"],
    [{ startsAt: "2026-12-28T10:00", endsAt: "2026-12-28T10:00" }, "endsAt"],
    [{ usageLimit: "0" }, "usageLimit"],
    [{ perCustomerLimit: "-1" }, "perCustomerLimit"],
  ] as [Record<string, string>, string][])("refuses %j", (values, field) => {
    const form = parse(values);
    expect(Object.keys((!form.ok && form.fieldErrors) || {})).toEqual([field]);
  });
});

it("tells why a voucher can or cannot be used", () => {
  const now = new Date("2026-12-28T00:00:00Z");
  const before = new Date("2026-12-27T00:00:00Z");
  const after = new Date("2026-12-29T00:00:00Z");
  const base = {
    isActive: true,
    startsAt: null,
    endsAt: null,
    usageLimit: null,
    usedCount: 5,
  };
  expect(voucherStatus(base, now)).toBe("active");
  expect(voucherStatus({ ...base, isActive: false }, now)).toBe("inactive");
  expect(voucherStatus({ ...base, startsAt: after }, now)).toBe("scheduled");
  expect(voucherStatus({ ...base, endsAt: now }, now)).toBe("ended");
  expect(voucherStatus({ ...base, usageLimit: 5 }, now)).toBe("usedUp");
  expect(
    voucherStatus({ ...base, startsAt: before, endsAt: after }, now),
  ).toBe("active");
});

describe("saving", () => {
  it("creates a voucher once per code", async () => {
    const data = input({ code: "SEKALI" });
    expect(await createVoucher(db, data)).toMatchObject({ ok: true });
    const taken = { ok: false, fieldErrors: { code: [expect.any(String)] } };
    expect(await createVoucher(db, data)).toEqual(taken);
    const other = await add();
    expect(await updateVoucher(db, other.id, data)).toEqual(taken);
  });

  it("does not lower the usage limit below the uses", async () => {
    const { id } = await add({ usedCount: 3, usageLimit: 10 });
    expect(
      await updateVoucher(db, id, input({ code: "BATAS", usageLimit: "2" })),
    ).toMatchObject({ ok: false, fieldErrors: { usageLimit: [expect.stringContaining("3")] } });
    expect(
      await updateVoucher(db, id, input({ code: "BATAS", usageLimit: "3" })),
    ).toMatchObject({ ok: true });
    expect(await find(id)).toMatchObject({
      code: "BATAS",
      usageLimit: 3,
      usedCount: 3,
      status: "usedUp",
    });
  });

  it("deactivates and activates", async () => {
    const { id } = await add();
    await setVoucherActive(db, id, false);
    expect(await find(id)).toMatchObject({ status: "inactive" });
    await setVoucherActive(db, id, true);
    expect(await find(id)).toMatchObject({ status: "active" });
  });

  it("reports a voucher that is gone", async () => {
    const id = crypto.randomUUID();
    const gone = { ok: false, formError: expect.any(String) };
    expect(await updateVoucher(db, id, input({ code: "GONE" }))).toEqual(gone);
    expect(await setVoucherActive(db, id, false)).toEqual(gone);
  });
});

describe("deleteVoucher", () => {
  it("deletes an unused voucher", async () => {
    const { id } = await add();
    expect(await deleteVoucher(db, id)).toMatchObject({ ok: true });
    expect(await find(id)).toBeUndefined();
  });

  it("keeps a used voucher, also after its order expired", async () => {
    const { id } = await add({ usedCount: 1 });
    const { order } = await createTestOrder(db, { voucherId: id });
    expect(await deleteVoucher(db, id)).toMatchObject({ ok: false });
    await db.transaction((tx) => moveOrder(tx, order.id, "expired"));
    expect(await find(id)).toMatchObject({ usedCount: 0, hasOrders: true });
    expect(await deleteVoucher(db, id)).toMatchObject({ ok: false });
    const [kept] = await db.select().from(voucher).where(eq(voucher.id, id));
    expect(kept).toBeDefined();
  });
});
