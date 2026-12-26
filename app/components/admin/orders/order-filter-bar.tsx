import { SearchIcon } from "lucide-react";
import { useState } from "react";
import { Form, useNavigate } from "react-router";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "~/components/ui/native-select";
import type { OrderFilters } from "~/lib/orders/admin-orders.server";
import { statusOptions } from "./order-status";

const filterOptions = [
  { value: "to_ship", label: "To ship" },
  { value: "needs_refund", label: "Needs refund" },
  ...statusOptions,
] as const;

/** The query string for these filters, without the ones that are not set. */
export function orderSearch({ q, status, page }: OrderFilters): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  if (page > 1) params.set("page", String(page));
  return params.size > 0 ? `?${params}` : "";
}

/** `filters` are the ones in the URL. */
export function OrderFilterBar({ filters }: { filters: OrderFilters }) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState(filters);

  // Follow the URL, e.g. after the back button.
  const [applied, setApplied] = useState(filters);
  if (applied !== filters) {
    setApplied(filters);
    setDraft(filters);
  }

  function apply(change: Partial<OrderFilters>) {
    const next = { ...draft, ...change, page: 1 };
    setDraft(next);
    navigate({ search: orderSearch(next) });
  }

  return (
    <Form
      role="search"
      aria-label="Orders"
      className="flex flex-col gap-2 sm:flex-row"
      onSubmit={(event) => {
        event.preventDefault();
        apply({ q: draft.q.trim() });
      }}
    >
      <div className="flex flex-1 gap-2">
        <Input
          type="search"
          name="q"
          aria-label="Search by order number, email, or tracking number"
          placeholder="Order number, email, or tracking number"
          value={draft.q}
          onChange={(event) => setDraft({ ...draft, q: event.target.value })}
        />
        <Button type="submit" variant="outline" size="icon" aria-label="Search">
          <SearchIcon aria-hidden="true" />
        </Button>
      </div>
      <NativeSelect
        name="status"
        aria-label="Status"
        className="w-full sm:w-44"
        value={draft.status ?? ""}
        onChange={(event) =>
          apply({
            status: filterOptions.find(
              ({ value }) => value === event.target.value,
            )?.value,
          })
        }
      >
        <NativeSelectOption value="">All orders</NativeSelectOption>
        {filterOptions.map(({ value, label }) => (
          <NativeSelectOption key={value} value={value}>
            {label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Form>
  );
}
