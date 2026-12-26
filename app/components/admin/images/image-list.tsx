import { ArrowDownIcon, ArrowUpIcon, Trash2Icon } from "lucide-react";
import { useEffect, useId } from "react";
import { useFetcher } from "react-router";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Field, FieldError, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { NativeSelect, NativeSelectOption } from "~/components/ui/native-select";
import { toast } from "~/components/ui/toast";
import type { getProductImages } from "~/lib/catalog/images.server";
import type { ActionResult } from "~/lib/form";
import { MAX_ALT_LENGTH } from "./limits";

type ProductImages = Awaited<ReturnType<typeof getProductImages>>;
type Image = ProductImages["images"][number];
type Variant = ProductImages["variants"][number];

type ImageListProps = ProductImages & { optionNames: string[] };

export function ImageList({ images, variants, optionNames }: ImageListProps) {
  // Lives here, not in the item, because a deleted item disappears.
  const fetcher = useFetcher<ActionResult>();
  const result = fetcher.data;
  const altHelpId = useId();

  useEffect(() => {
    if (result && !result.ok) {
      toast.add({ title: result.formError, type: "error" });
    }
  }, [result]);

  return (
    <div className="flex flex-col gap-3">
      <p id={altHelpId} className="text-sm text-muted-foreground">
        Alt text describes an image to shoppers who cannot see it.
      </p>
      <p role="status" className="sr-only">
        {result?.ok && result.message}
      </p>
      <ol className="divide-y rounded-xl border">
        {images.map((image, index) => (
          <ImageItem
            key={image.id}
            image={image}
            index={index}
            count={images.length}
            variants={variants}
            optionNames={optionNames}
            altHelpId={altHelpId}
            busy={fetcher.state !== "idle"}
            onMove={(position) =>
              fetcher.submit(
                { intent: "move", imageId: image.id, position },
                { method: "post" },
              )
            }
            onDelete={() =>
              fetcher.submit(
                { intent: "delete", imageId: image.id },
                { method: "post" },
              )
            }
          />
        ))}
      </ol>
    </div>
  );
}

type ImageItemProps = {
  image: Image;
  index: number;
  count: number;
  variants: Variant[];
  optionNames: string[];
  altHelpId: string;
  busy: boolean;
  onMove: (position: number) => void;
  onDelete: () => void;
};

function ImageItem({
  image,
  index,
  count,
  variants,
  optionNames,
  altHelpId,
  busy,
  onMove,
  onDelete,
}: ImageItemProps) {
  const label = `image ${index + 1}`;
  return (
    <li className="flex flex-col gap-4 p-4 md:flex-row">
      <div className="flex gap-4">
        <img
          src={`/images/${image.r2Key}`}
          alt={image.alt}
          loading="lazy"
          className="size-28 shrink-0 rounded-lg border bg-muted object-contain"
        />
        <div className="flex flex-col items-start gap-2 md:w-28">
          {index === 0 ? (
            <Badge>Main image</Badge>
          ) : (
            <span className="text-sm text-muted-foreground">
              {index + 1} of {count}
            </span>
          )}
          <div className="flex gap-1">
            <Button
              variant="outline"
              size="icon"
              className="max-md:size-11 data-disabled:opacity-50"
              aria-label={`Move ${label} up`}
              disabled={busy || index === 0}
              focusableWhenDisabled
              onClick={() => onMove(index - 1)}
            >
              <ArrowUpIcon aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="max-md:size-11 data-disabled:opacity-50"
              aria-label={`Move ${label} down`}
              disabled={busy || index === count - 1}
              focusableWhenDisabled
              onClick={() => onMove(index + 1)}
            >
              <ArrowDownIcon aria-hidden="true" />
            </Button>
            <DeleteImage label={label} busy={busy} onDelete={onDelete} />
          </div>
        </div>
      </div>
      <ImageDetails
        image={image}
        variants={variants}
        optionNames={optionNames}
        altHelpId={altHelpId}
      />
    </li>
  );
}

type DeleteImageProps = { label: string; busy: boolean; onDelete: () => void };

function DeleteImage({ label, busy, onDelete }: DeleteImageProps) {
  return (
    <AlertDialog>
      <AlertDialogTrigger
        disabled={busy}
        render={
          <Button
            variant="destructive"
            size="icon"
            className="max-md:size-11"
            aria-label={`Delete ${label}`}
          />
        }
      >
        <Trash2Icon aria-hidden="true" />
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {label}?</AlertDialogTitle>
          <AlertDialogDescription>
            The image is removed from the store. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="max-md:h-11">Cancel</AlertDialogCancel>
          <AlertDialogCancel
            variant="destructive"
            className="max-md:h-11"
            onClick={onDelete}
          >
            Delete
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

type ImageDetailsProps = {
  image: Image;
  variants: Variant[];
  optionNames: string[];
  altHelpId: string;
};

function ImageDetails({
  image,
  variants,
  optionNames,
  altHelpId,
}: ImageDetailsProps) {
  const fetcher = useFetcher<ActionResult>();
  const result = fetcher.data;
  const saving = fetcher.state !== "idle";
  const errors = result?.ok === false ? result.fieldErrors : undefined;
  const altId = useId();
  const variantId = useId();

  useEffect(() => {
    if (result?.ok) toast.add({ title: result.message, type: "success" });
    else if (result?.formError) {
      toast.add({ title: result.formError, type: "error" });
    }
  }, [result]);

  return (
    <fetcher.Form
      method="post"
      className="flex min-w-0 flex-1 flex-col gap-3 md:flex-row md:items-start"
    >
      <input type="hidden" name="intent" value="update" />
      <input type="hidden" name="imageId" value={image.id} />
      <Field data-invalid={!!errors?.alt}>
        <FieldLabel htmlFor={altId}>Alt text</FieldLabel>
        <Input
          id={altId}
          name="alt"
          defaultValue={image.alt}
          maxLength={MAX_ALT_LENGTH}
          autoComplete="off"
          aria-describedby={altHelpId}
          aria-invalid={!!errors?.alt}
          className="max-md:h-11"
        />
        <FieldError>{errors?.alt?.[0]}</FieldError>
      </Field>
      {variants.length > 0 && (
        <Field data-invalid={!!errors?.variantId}>
          <FieldLabel htmlFor={variantId}>Variant</FieldLabel>
          <NativeSelect
            id={variantId}
            name="variantId"
            defaultValue={image.variantId ?? ""}
            aria-invalid={!!errors?.variantId}
            className="max-md:[&_select]:h-11"
          >
            <NativeSelectOption value="">All variants</NativeSelectOption>
            {variants.map((variant) => (
              <NativeSelectOption key={variant.id} value={variant.id}>
                {describeVariant(variant, optionNames)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldError>{errors?.variantId?.[0]}</FieldError>
        </Field>
      )}
      <Button
        type="submit"
        variant="outline"
        className="max-md:h-11 data-disabled:opacity-50 md:mt-7"
        disabled={saving}
        focusableWhenDisabled
      >
        {saving ? "Saving..." : "Save"}
      </Button>
    </fetcher.Form>
  );
}

/** "M / Black (SKU-1)", or only the SKU for a variant without options. */
function describeVariant({ sku, options }: Variant, optionNames: string[]) {
  const values = optionNames.map((name) => options[name]).filter(Boolean);
  return values.length > 0 ? `${values.join(" / ")} (${sku})` : sku;
}
