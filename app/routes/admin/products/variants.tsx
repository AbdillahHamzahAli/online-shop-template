import { variantActionSchema } from "~/components/admin/variants/forms.server";
import { VariantsPage } from "~/components/admin/variants/variants-page";
import { useProduct } from "~/lib/catalog/use-product";
import {
  adjustStock,
  createVariant,
  deleteVariant,
  listVariants,
  setOptionNames,
  updateVariant,
} from "~/lib/catalog/variants.server";
import { type ActionResult, parseForm } from "~/lib/form";
import { dbContext } from "~/lib/server/context.server";
import { requireUuid } from "~/lib/server/params.server";
import { logRefusal } from "~/lib/server/log.server";
import type { Route } from "./+types/variants";

export async function loader({ params, context }: Route.LoaderArgs) {
  const productId = requireUuid(params.productId);
  return { variants: await listVariants(context.get(dbContext), productId) };
}

export async function action({
  request,
  params,
  context,
}: Route.ActionArgs): Promise<ActionResult> {
  const productId = requireUuid(params.productId);
  const db = context.get(dbContext);
  const form = parseForm(variantActionSchema, await request.formData());
  if (!form.ok) return form;

  const { data } = form;
  switch (data.intent) {
    case "set-options":
      return logRefusal(setOptionNames(db, productId, data.optionNames));
    case "create":
      return logRefusal(createVariant(db, productId, data));
    case "update":
      return logRefusal(updateVariant(db, productId, data.variantId, data));
    case "adjust-stock": {
      const delta = data.direction === "add" ? data.quantity : -data.quantity;
      return logRefusal(adjustStock(db, productId, data.variantId, delta));
    }
    case "delete":
      return logRefusal(deleteVariant(db, productId, data.variantId));
  }
}

export default function ProductVariants({ loaderData }: Route.ComponentProps) {
  return <VariantsPage product={useProduct()} variants={loaderData.variants} />;
}
