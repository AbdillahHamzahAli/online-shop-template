import { SearchIcon } from "lucide-react";
import { useState } from "react";
import { Form, useNavigate } from "react-router";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "~/components/ui/native-select";
import type { CategoryListItem } from "~/lib/catalog/categories.server";
import type { ProductFilters } from "~/lib/catalog/products.server";
import { statusOptions } from "./product-status";

/** The query string for these filters, without the ones that are not set. */
export function productSearch({
  q,
  status,
  category,
  page,
}: ProductFilters): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  if (category) params.set("category", category);
  if (page > 1) params.set("page", String(page));
  return params.size > 0 ? `?${params}` : "";
}

type ProductFilterBarProps = {
  /** The filters in the URL. */
  filters: ProductFilters;
  categories: CategoryListItem[];
};

export function ProductFilterBar({
  filters,
  categories,
}: ProductFilterBarProps) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState(filters);

  // Follow the URL, e.g. after the back button.
  const [applied, setApplied] = useState(filters);
  if (applied !== filters) {
    setApplied(filters);
    setDraft(filters);
  }

  function apply(change: Partial<ProductFilters> = {}) {
    const next = { ...draft, ...change, page: 1 };
    setDraft(next);
    navigate({ search: productSearch(next) });
  }

  const categoryIsKnown =
    !draft.category ||
    draft.category === "none" ||
    categories.some(({ id }) => id === draft.category);

  return (
    <Form
      role="search"
      aria-label="Products"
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
          aria-label="Search by name or SKU"
          placeholder="Search by name or SKU"
          value={draft.q}
          onChange={(event) => setDraft({ ...draft, q: event.target.value })}
        />
        <Button
          type="submit"
          variant="outline"
          size="icon"
          aria-label="Search"
        >
          <SearchIcon aria-hidden="true" />
        </Button>
      </div>
      <div className="flex gap-2">
        <NativeSelect
          name="status"
          aria-label="Status"
          className="flex-1 sm:w-36 sm:flex-none"
          value={draft.status ?? ""}
          onChange={(event) =>
            apply({
              status: statusOptions.find(
                ({ value }) => value === event.target.value,
              )?.value,
            })
          }
        >
          <NativeSelectOption value="">All statuses</NativeSelectOption>
          {statusOptions.map(({ value, label }) => (
            <NativeSelectOption key={value} value={value}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          name="category"
          aria-label="Category"
          className="min-w-0 flex-1 sm:w-48 sm:flex-none"
          value={draft.category ?? ""}
          onChange={(event) =>
            apply({ category: event.target.value || undefined })
          }
        >
          <NativeSelectOption value="">All categories</NativeSelectOption>
          <NativeSelectOption value="none">Uncategorised</NativeSelectOption>
          {categories.map(({ id, name }) => (
            <NativeSelectOption key={id} value={id}>
              {name}
            </NativeSelectOption>
          ))}
          {!categoryIsKnown && (
            <NativeSelectOption value={draft.category}>
              Deleted category
            </NativeSelectOption>
          )}
        </NativeSelect>
      </div>
    </Form>
  );
}
