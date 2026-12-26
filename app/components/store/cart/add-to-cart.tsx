import { useEffect, useEffectEvent, useState } from "react";
import { useFetcher, useNavigate } from "react-router";
import { QuantityField } from "~/components/store/quantity-field";
import { Button } from "~/components/ui/button";
import { toast } from "~/components/ui/toast";
import type { action } from "~/routes/store/cart";

type AddToCartProps = {
  variant: { id: string; stock: number };
  productName: string;
};

/** Give it the variant as its key, so that a new variant starts with one unit. */
export function AddToCart({ variant, productName }: AddToCartProps) {
  const fetcher = useFetcher<typeof action>();
  const [quantity, setQuantity] = useState<number | null>(1);
  const navigate = useNavigate();
  const { data } = fetcher;
  const isPending = fetcher.state !== "idle";

  const handleResult = useEffectEvent((result: typeof data) => {
    if (!result?.ok) return;
    const id = toast.add({
      title: "Added to cart",
      description: productName,
      type: "success",
      actionProps: {
        children: "View cart",
        onClick: () => {
          toast.close(id);
          void navigate("/cart");
        },
      },
    });
  });
  useEffect(() => handleResult(data), [data]);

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
      <p role="alert" className="text-destructive empty:hidden">
        {!isPending && data?.ok === false && data.formError}
      </p>
    </fetcher.Form>
  );
}
