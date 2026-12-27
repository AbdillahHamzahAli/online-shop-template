import { renderToString } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { beforeAll, expect, it } from "vitest";
import { PaymentPanel } from "~/components/store/order/payment-panel";
import type { Db } from "~/db/client.server";
import { findOrder } from "~/lib/orders/queries.server";
import { createTestDb } from "~/test/db.server";
import { createTestOrder } from "~/test/orders.server";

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
  expect(html).toContain("28 December 2099 at 00:05 WIB");
  expect(html).toContain("Pay now");
});

it("explains why there is nothing to pay with", async () => {
  const closed = await render(later, false);
  expect(closed).toContain("Payment is not open yet");
  const timeUp = await render(new Date("2020-01-01T00:00:00Z"));
  expect(timeUp).toContain("The time to pay is over");
  for (const html of [closed, timeUp]) {
    expect(html).not.toContain("<button");
  }
});
