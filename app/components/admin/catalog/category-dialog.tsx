import { useEffect, useState } from "react";
import { useFetcher } from "react-router";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { FieldError, FieldGroup } from "~/components/ui/field";
import type { CategoryListItem } from "~/lib/catalog/categories.server";
import type { ActionResult } from "~/lib/form";
import { NameSlugFields } from "./name-slug-fields";

type CategoryDialogProps = {
  /** The button that opens the dialog. */
  trigger: React.ReactElement;
  /** The category to edit; leave out to create one. */
  category?: CategoryListItem;
};

export function CategoryDialog({ trigger, category }: CategoryDialogProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {category ? "Edit category" : "New category"}
          </DialogTitle>
        </DialogHeader>
        <CategoryForm category={category} onSaved={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

type CategoryFormProps = Pick<CategoryDialogProps, "category"> & {
  onSaved: () => void;
};

/** Mounted while the dialog is open, so every opening starts clean. */
function CategoryForm({ category, onSaved }: CategoryFormProps) {
  const fetcher = useFetcher<ActionResult>();
  const failure = fetcher.data?.ok === false ? fetcher.data : undefined;
  const saved = fetcher.state === "idle" && fetcher.data?.ok === true;

  useEffect(() => {
    if (saved) onSaved();
  }, [saved]);

  return (
    <fetcher.Form method="post" className="flex flex-col gap-4">
      <input
        type="hidden"
        name="intent"
        value={category ? "update" : "create"}
      />
      {category && (
        <input type="hidden" name="categoryId" value={category.id} />
      )}
      <FieldGroup>
        <NameSlugFields saved={category} errors={failure?.fieldErrors} />
      </FieldGroup>
      <FieldError>{failure?.formError}</FieldError>
      <DialogFooter>
        <Button type="submit" disabled={fetcher.state !== "idle"}>
          {category ? "Save" : "Create category"}
        </Button>
      </DialogFooter>
    </fetcher.Form>
  );
}
