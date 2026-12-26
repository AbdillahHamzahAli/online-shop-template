import { useFetcher } from "react-router";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { FieldError } from "~/components/ui/field";
import type { ActionResult } from "~/lib/form";

type ConfirmDeleteProps = {
  /** The button that opens the dialog. */
  trigger: React.ReactElement;
  title: string;
  description: string;
  /** Extra form fields, sent along with `intent=delete`. */
  children?: React.ReactNode;
};

/** Posts `intent=delete` to the current route after confirmation. */
export function ConfirmDelete({
  trigger,
  title,
  description,
  children,
}: ConfirmDeleteProps) {
  const fetcher = useFetcher<ActionResult>();
  const error = fetcher.data?.ok === false && fetcher.data.formError;
  return (
    <AlertDialog>
      <AlertDialogTrigger render={trigger} />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <FieldError>{error}</FieldError>
        <fetcher.Form method="post">
          {children}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              type="submit"
              name="intent"
              value="delete"
              variant="destructive"
              disabled={fetcher.state !== "idle"}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </fetcher.Form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
