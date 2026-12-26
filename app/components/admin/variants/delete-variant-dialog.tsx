import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { FieldError } from "~/components/ui/field";
import type { AdminVariant } from "~/lib/catalog/variants.server";
import { useActionFetcher } from "./use-action-fetcher";

type DeleteVariantDialogProps = {
  variant: AdminVariant;
  label: string;
  onClose: () => void;
};

export function DeleteVariantDialog({
  variant,
  label,
  onClose,
}: DeleteVariantDialogProps) {
  const { Form, pending, formError } = useActionFetcher(onClose);
  return (
    <AlertDialog open onOpenChange={onClose}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">
            Delete {label}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Its price and stock are deleted and it disappears from shopping
            carts. Past orders do not change. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <FieldError>{formError}</FieldError>
        <Form method="post">
          <input type="hidden" name="intent" value="delete" />
          <input type="hidden" name="variantId" value={variant.id} />
          <AlertDialogFooter>
            <AlertDialogCancel className="max-md:h-11">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              type="submit"
              variant="destructive"
              disabled={pending}
              className="max-md:h-11"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </Form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
