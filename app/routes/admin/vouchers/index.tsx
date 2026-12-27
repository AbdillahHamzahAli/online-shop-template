import { PlusIcon, TicketPercentIcon } from "lucide-react";
import { useState } from "react";
import { data } from "react-router";
import { VoucherForm } from "~/components/admin/vouchers/voucher-form";
import { VoucherList } from "~/components/admin/vouchers/voucher-list";
import { Button } from "~/components/ui/button";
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
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { type ActionResult, parseForm } from "~/lib/form";
import { dbContext } from "~/lib/server/context.server";
import { requireUuid } from "~/lib/server/params.server";
import { logRefusal } from "~/lib/server/log.server";
import {
  createVoucher,
  deleteVoucher,
  listVouchers,
  setVoucherActive,
  updateVoucher,
  voucherForm,
  type VoucherListItem,
} from "~/lib/vouchers/manage-vouchers.server";
import type { Route } from "./+types/index";

export async function loader({ context }: Route.LoaderArgs) {
  return { vouchers: await listVouchers(context.get(dbContext)) };
}

export async function action({
  request,
  context,
}: Route.ActionArgs): Promise<ActionResult> {
  const db = context.get(dbContext);
  const formData = await request.formData();
  const voucherId = () => requireUuid(String(formData.get("voucherId")));

  switch (formData.get("intent")) {
    case "create": {
      const form = parseForm(voucherForm, formData);
      return form.ok ? logRefusal(createVoucher(db, form.data)) : form;
    }
    case "update": {
      const form = parseForm(voucherForm, formData);
      return form.ok
        ? logRefusal(updateVoucher(db, voucherId(), form.data))
        : form;
    }
    case "set-active":
      return logRefusal(
        setVoucherActive(db, voucherId(), formData.get("isActive") === "true"),
      );
    case "delete":
      return logRefusal(deleteVoucher(db, voucherId()));
    default:
      throw data(null, { status: 400, statusText: "Bad Request" });
  }
}

export function meta() {
  return [{ title: "Vouchers | Admin" }];
}

export default function Vouchers({ loaderData }: Route.ComponentProps) {
  const { vouchers } = loaderData;
  const [dialog, setDialog] = useState<"new" | VoucherListItem>();
  const close = () => setDialog(undefined);
  const edited = dialog === "new" ? undefined : dialog;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Vouchers</h1>
        <Button
          size="lg"
          className="max-md:h-11"
          onClick={() => setDialog("new")}
        >
          <PlusIcon aria-hidden="true" />
          New voucher
        </Button>
      </div>
      {vouchers.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TicketPercentIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>No vouchers yet</EmptyTitle>
            <EmptyDescription>
              Shoppers enter a voucher code at checkout for a discount.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <VoucherList vouchers={vouchers} onEdit={setDialog} />
      )}
      {dialog && (
        <Dialog open onOpenChange={(open) => !open && close()}>
          <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
            <DialogHeader>
              <DialogTitle className="pr-8 wrap-anywhere">
                {edited ? `Edit ${edited.code}` : "New voucher"}
              </DialogTitle>
            </DialogHeader>
            <VoucherForm voucher={edited} onSuccess={close} />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
