import { useState } from "react";
import { Link, useFetcher } from "react-router";
import { QuantityField } from "~/components/store/quantity-field";
import { Button } from "~/components/ui/button";
import type { action } from "~/routes/store/cart";

type AddToCartProps = { variant: { id: string; stock: number } };

/** Give it the variant as its key, so that a new variant starts with one unit. */
export function AddToCart({ variant }: AddToCartProps) {
  const fetcher = useFetcher<typeof action>();
  const [quantity, setQuantity] = useState<number | null>(1);
  const isPending = fetcher.state !== "idle";
  if (variant.stock === 0) {
    return (
      <Button disabled className="h-12 text-base">
        Sold out
      </Button>
    );
  }
  return (
    <fetcher.Form
      method="post"
      action="/cart"
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="intent" value="add" />
      <input type="hidden" name="variantId" value={variant.id} />
      <input type="hidden" name="quantity" value={quantity ?? 1} />
      <div className="flex gap-3">
        <QuantityField
          label="Quantity"
          value={quantity}
          max={variant.stock}
          onChange={setQuantity}
        />
        <Button
          type="submit"
          disabled={isPending}
          className="h-auto min-h-11 flex-1 text-base"
        >
          {isPending ? "Adding…" : "Add to cart"}
        </Button>
      </div>
      <p role="status" className="min-h-6">
        {!isPending && fetcher.data?.ok && (
          <>
            Added to your cart.{" "}
            <Link to="/cart" className="underline underline-offset-4">
              View cart
            </Link>
          </>
        )}
        {!isPending && fetcher.data?.ok === false && (
          <span className="text-destructive">{fetcher.data.formError}</span>
        )}
      </p>
    </fetcher.Form>
  );
}
