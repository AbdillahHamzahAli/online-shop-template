import { renderToString } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { beforeAll, expect, it } from "vitest";
import type { Db } from "~/db/client.server";
import { findOrder } from "~/lib/orders/queries.server";
import { createTestDb } from "~/test/db.server";
import { createTestOrder } from "~/test/orders.server";
import { PaymentPanel } from "./payment-panel";

let db: Db;

beforeAll(async () => {
  db = await createTestDb();
});

async function render(expiresAt: Date, isPaymentOpen?: boolean) {
  const created = await createTestOrder(db, { expiresAt });
  const order = (await findOrder(db, created.order.id))!;
  const Stub = createRoutesStub([
    {
      path: "/",
      Component: () => (
        <PaymentPanel order={order} isPaymentOpen={isPaymentOpen} />
      ),
    },
  ]);
  return renderToString(<Stub />);
}

const later = new Date("2099-12-27T17:05:00Z");

it("offers payment until the deadline in WIB", async () => {
  const html = await render(later);
  expect(html).toContain("28 Desember 2099 pukul 00.05 WIB");
  expect(html).toContain("Bayar sekarang");
});

it("explains why there is nothing to pay with", async () => {
  const closed = await render(later, false);
  expect(closed).toContain("Pembayaran belum dibuka");
  const timeUp = await render(new Date("2020-01-01T00:00:00Z"));
  expect(timeUp).toContain("Batas waktu pembayaran sudah lewat");
  for (const html of [closed, timeUp]) {
    expect(html).not.toContain("<button");
  }
});
