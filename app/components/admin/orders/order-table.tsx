import { Link } from "react-router";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { formatRupiah } from "~/lib/format";
import type { OrderListItem } from "~/lib/orders/admin-orders.server";
import { formatDateTime } from "~/lib/orders/dates";
import { NeedsRefundBadge, OrderStatusBadge } from "./order-status";

/** On small screens, customer, date, and total move below the order number. */
export function OrderTable({ orders }: { orders: OrderListItem[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-4">Order</TableHead>
          <TableHead className="max-md:hidden">Customer</TableHead>
          <TableHead className="max-md:pr-4">Status</TableHead>
          <TableHead className="pr-4 text-right max-md:hidden">Total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {orders.map((order) => (
          <OrderRow key={order.id} order={order} />
        ))}
      </TableBody>
    </Table>
  );
}

function OrderRow({ order }: { order: OrderListItem }) {
  const customer = (
    <>
      <div>{order.recipientName}</div>
      <div className="text-muted-foreground">{order.customerEmail}</div>
    </>
  );
  return (
    <TableRow>
      <TableCell className="pl-4 whitespace-normal wrap-anywhere">
        <Link
          to={`/admin/orders/${order.id}`}
          className="font-medium underline-offset-4 hover:underline"
        >
          {order.orderNumber}
        </Link>
        <div className="text-muted-foreground">
          {formatDateTime(order.createdAt)}
        </div>
        <div className="md:hidden">
          {customer}
          <div className="tabular-nums">{formatRupiah(order.total)}</div>
        </div>
      </TableCell>
      <TableCell className="whitespace-normal wrap-anywhere max-md:hidden">
        {customer}
      </TableCell>
      <TableCell className="max-md:pr-4">
        <div className="flex flex-wrap gap-1 max-md:flex-col">
          <OrderStatusBadge status={order.status} />
          {order.needsRefund && <NeedsRefundBadge />}
        </div>
      </TableCell>
      <TableCell className="pr-4 text-right tabular-nums max-md:hidden">
        {formatRupiah(order.total)}
      </TableCell>
    </TableRow>
  );
}
