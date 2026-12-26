import { type ReactElement, type ReactNode, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";

type FormDialogProps = {
  /** The button that opens the dialog. */
  trigger: ReactElement;
  title: string;
  /** The form. Mounted while the dialog is open, so it always starts clean. */
  children: (close: () => void) => ReactNode;
};

export function FormDialog({ trigger, title, children }: FormDialogProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug wrap-anywhere">
            {title}
          </DialogTitle>
        </DialogHeader>
        {children(() => setOpen(false))}
      </DialogContent>
    </Dialog>
  );
}
