import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "~/components/ui/empty";
import type { AdminProduct } from "~/lib/catalog/use-product";
import type { AdminVariant } from "~/lib/catalog/variants.server";
import { DeleteVariantDialog } from "./delete-variant-dialog";
import { OptionsForm } from "./options-form";
import { StockForm } from "./stock-form";
import { VariantForm } from "./variant-form";
import { type VariantAction, VariantList } from "./variant-list";

type OpenDialog =
  { action: "add" } | { action: VariantAction; variant: AdminVariant };

type VariantsPageProps = { product: AdminProduct; variants: AdminVariant[] };

export function VariantsPage({ product, variants }: VariantsPageProps) {
  const { optionNames } = product;
  const [dialog, setDialog] = useState<OpenDialog>();
  const close = () => setDialog(undefined);

  const hasOptions = optionNames.length > 0;
  const labelOf = (variant: AdminVariant) =>
    hasOptions
      ? optionNames.map((name) => variant.options[name]).join(" / ")
      : variant.sku;
  // The latest version of the variant, or the last known one if it was deleted.
  const selected =
    dialog && "variant" in dialog
      ? (variants.find((v) => v.id === dialog.variant.id) ?? dialog.variant)
      : undefined;

  const list = (
    <VariantList
      variants={variants}
      labelOf={labelOf}
      onAction={(action, variant) => setDialog({ action, variant })}
    />
  );
  const options = (
    <OptionsForm
      // Shows the saved names again after they changed.
      key={optionNames.join()}
      optionNames={optionNames}
      locked={variants.length > 0}
    />
  );
  return (
    <>
      {hasOptions ? (
        <>
          {options}
          <section className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-lg font-semibold">Variants</h2>
              <Button
                className="max-md:h-11"
                onClick={() => setDialog({ action: "add" })}
              >
                <PlusIcon aria-hidden="true" />
                Add variant
              </Button>
            </div>
            {variants.length > 0 ? (
              list
            ) : (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyTitle>No variants yet</EmptyTitle>
                  <EmptyDescription>
                    Add one variant for each combination you sell, with its own
                    price and stock.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </section>
        </>
      ) : variants.length > 0 ? (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">Price and stock</h2>
          {list}
          <p className="text-sm text-muted-foreground">
            To sell this product in several sizes or colors, delete this entry
            first, then add options.
          </p>
        </section>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Price and stock</h2>
              </CardTitle>
              <CardDescription>
                For a product with only one version.
              </CardDescription>
            </CardHeader>
            <CardContent className="max-w-xl">
              <VariantForm optionNames={[]} />
            </CardContent>
          </Card>
          {options}
        </>
      )}

      {dialog?.action === "add" && (
        <FormDialog title="Add variant" onClose={close}>
          <VariantForm
            optionNames={optionNames}
            similarTo={variants.at(-1)}
            onSuccess={close}
          />
        </FormDialog>
      )}
      {selected && dialog?.action === "edit" && (
        <FormDialog title={`Edit ${labelOf(selected)}`} onClose={close}>
          <VariantForm
            optionNames={optionNames}
            variant={selected}
            onSuccess={close}
          />
        </FormDialog>
      )}
      {selected && dialog?.action === "stock" && (
        <FormDialog
          title={`Adjust stock of ${labelOf(selected)}`}
          onClose={close}
        >
          <StockForm variant={selected} onSuccess={close} />
        </FormDialog>
      )}
      {selected && dialog?.action === "delete" && (
        <DeleteVariantDialog
          variant={selected}
          label={labelOf(selected)}
          onClose={close}
        />
      )}
    </>
  );
}

type FormDialogProps = {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
};

function FormDialog({ title, onClose, children }: FormDialogProps) {
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug wrap-anywhere">
            {title}
          </DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
