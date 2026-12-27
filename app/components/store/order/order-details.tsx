import { courierName } from "~/lib/orders/courier-name";
import type { OrderDetails as Details } from "~/lib/orders/queries.server";
import { OrderCard } from "./order-card";

/** Who gets the order, where, and how. */
export function OrderDetails({ order }: { order: Details }) {
  return (
    <OrderCard title="Order details">
      <dl className="grid w-full gap-x-8 gap-y-5 sm:grid-cols-2">
        <Detail label="Contact information">
          {order.customerEmail}
          <br />
          {order.phone}
        </Detail>
        <Detail label="Shipping address" className="sm:row-span-2">
          {order.recipientName}
          <br />
          {order.street}
          <br />
          {order.subdistrict}, {order.district}
          <br />
          {order.city}, {order.province} {order.postalCode}
        </Detail>
        <Detail label="Shipping method">
          {courierName(order.courier)} {order.courierService}
        </Detail>
        {order.note && (
          <Detail label="Note" className="sm:col-span-2">
            {order.note}
          </Detail>
        )}
      </dl>
    </OrderCard>
  );
}

type DetailProps = {
  label: string;
  className?: string;
  children: React.ReactNode;
};

function Detail({ label, className, children }: DetailProps) {
  return (
    <div className={className}>
      <dt className="mb-1 font-semibold">{label}</dt>
      <dd className="wrap-anywhere">{children}</dd>
    </div>
  );
}
