import { data, redirect, useFetcher } from "react-router";
import { ConfirmDelete } from "~/components/admin/catalog/confirm-delete";
import { ProductFields } from "~/components/admin/catalog/product-fields";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { FieldError, FieldGroup } from "~/components/ui/field";
import { toast } from "~/components/ui/toast";
import {
  type CategoryListItem,
  listCategories,
} from "~/lib/catalog/categories.server";
import {
  deleteProduct,
  productForm,
  type ProductStatus,
  setProductStatus,
  statusForm,
  updateProduct,
} from "~/lib/catalog/products.server";
import { type AdminProduct, useProduct } from "~/lib/catalog/use-product";
import { type ActionResult, parseForm } from "~/lib/form";
import { dbContext, imagesContext } from "~/lib/server/context.server";
import { requireUuid } from "~/lib/server/params.server";
import { logRefusal } from "~/lib/server/log.server";
import type { Route } from "./+types/details";

export async function loader({ context }: Route.LoaderArgs) {
  return { categories: await listCategories(context.get(dbContext)) };
}

export async function action({
  request,
  params,
  context,
}: Route.ActionArgs): Promise<ActionResult & { redirectTo?: string }> {
  const db = context.get(dbContext);
  const productId = requireUuid(params.productId);
  const formData = await request.formData();

  switch (formData.get("intent")) {
    case "save": {
      const form = parseForm(productForm, formData);
      return form.ok
        ? logRefusal(updateProduct(db, productId, form.data))
        : form;
    }
    case "status": {
      const form = parseForm(statusForm, formData);
      return form.ok
        ? logRefusal(setProductStatus(db, productId, form.data.status))
        : form;
    }
    case "delete": {
      const bucket = context.get(imagesContext);
      const result = await logRefusal(deleteProduct(db, bucket, productId));
      return { ...result, redirectTo: "/admin/products" };
    }
    default:
      throw data(null, { status: 400, statusText: "Bad Request" });
  }
}

export async function clientAction({ serverAction }: Route.ClientActionArgs) {
  const { redirectTo, ...result } = await serverAction();
  if (result.ok) {
    toast.add({ title: result.message, type: "success" });
    if (redirectTo) return redirect(redirectTo);
  }
  return result;
}

export default function ProductDetails({ loaderData }: Route.ComponentProps) {
  const product = useProduct();
  return (
    <div className="grid items-start gap-6 lg:grid-cols-3">
      <DetailsForm
        key={product.id}
        product={product}
        categories={loaderData.categories}
      />
      <StatusCard product={product} />
    </div>
  );
}

type DetailsFormProps = {
  product: AdminProduct;
  categories: CategoryListItem[];
};

function DetailsForm({ product, categories }: DetailsFormProps) {
  const fetcher = useFetcher<ActionResult>();
  const failure = fetcher.data?.ok === false ? fetcher.data : undefined;
  return (
    <fetcher.Form
      method="post"
      className="flex flex-col gap-5 lg:col-span-2"
    >
      <input type="hidden" name="intent" value="save" />
      <FieldGroup>
        <ProductFields
          product={product}
          categories={categories}
          errors={failure?.fieldErrors}
        />
      </FieldGroup>
      <FieldError>{failure?.formError}</FieldError>
      <Button
        type="submit"
        size="lg"
        className="self-start"
        disabled={fetcher.state !== "idle"}
      >
        Save changes
      </Button>
    </fetcher.Form>
  );
}

const statusCards: Record<
  ProductStatus,
  { description: string; changes: { to: ProductStatus; label: string }[] }
> = {
  draft: {
    description: "Not visible to shoppers yet.",
    changes: [
      { to: "active", label: "Activate" },
      { to: "archived", label: "Archive" },
    ],
  },
  active: {
    description: "Visible to shoppers. Archive it to stop selling it.",
    changes: [
      { to: "archived", label: "Archive" },
      { to: "draft", label: "Move to drafts" },
    ],
  },
  archived: {
    description: "Hidden from shoppers. Only drafts can be deleted.",
    changes: [
      { to: "active", label: "Activate" },
      { to: "draft", label: "Move to drafts" },
    ],
  },
};

function StatusCard({ product }: { product: AdminProduct }) {
  const fetcher = useFetcher<ActionResult>();
  const { description, changes } = statusCards[product.status];
  const error = fetcher.data?.ok === false && fetcher.data.formError;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Status</h2>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <fetcher.Form method="post" className="contents">
            <input type="hidden" name="intent" value="status" />
            {changes.map(({ to, label }) => (
              <Button
                key={to}
                type="submit"
                name="status"
                value={to}
                size="lg"
                variant="outline"
                disabled={fetcher.state !== "idle"}
              >
                {label}
              </Button>
            ))}
          </fetcher.Form>
          {product.status === "draft" && (
            <ConfirmDelete
              title={`Delete ${product.name}?`}
              description="This also deletes its variants and images. It cannot be undone."
              trigger={
                <Button variant="destructive" size="lg">
                  Delete
                </Button>
              }
            />
          )}
        </div>
        <FieldError>{error}</FieldError>
      </CardContent>
    </Card>
  );
}
