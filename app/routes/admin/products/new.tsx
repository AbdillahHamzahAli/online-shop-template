import { ArrowLeftIcon } from "lucide-react";
import { Form, Link, redirect, useNavigation } from "react-router";
import { ProductFields } from "~/components/admin/catalog/product-fields";
import { Button } from "~/components/ui/button";
import { FieldError, FieldGroup } from "~/components/ui/field";
import { listCategories } from "~/lib/catalog/categories.server";
import { createProduct, productForm } from "~/lib/catalog/products.server";
import { parseForm } from "~/lib/form";
import { dbContext } from "~/lib/server/context.server";
import { logRefusal } from "~/lib/server/log.server";
import type { Route } from "./+types/new";

export async function loader({ context }: Route.LoaderArgs) {
  return { categories: await listCategories(context.get(dbContext)) };
}

export async function action({ request, context }: Route.ActionArgs) {
  const form = parseForm(productForm, await request.formData());
  if (!form.ok) return form;
  const result = await logRefusal(
    createProduct(context.get(dbContext), form.data),
  );
  return result.ok ? redirect(`/admin/products/${result.productId}`) : result;
}

export function meta() {
  return [{ title: "New product | Admin" }];
}

export default function NewProduct({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const isCreating = useNavigation().formMethod === "POST";
  return (
    <>
      <div className="flex flex-col items-start gap-2">
        <Link
          to="/admin/products"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" aria-hidden="true" />
          Products
        </Link>
        <h1 className="text-2xl font-semibold">New product</h1>
        <p className="text-muted-foreground">
          It starts as a draft. Add variants and images next.
        </p>
      </div>
      <Form method="post" className="flex max-w-2xl flex-col gap-5">
        <FieldGroup>
          <ProductFields
            categories={loaderData.categories}
            errors={actionData?.fieldErrors}
          />
        </FieldGroup>
        <FieldError>{actionData?.formError}</FieldError>
        <Button
          type="submit"
          size="lg"
          className="self-start"
          disabled={isCreating}
        >
          Create draft
        </Button>
      </Form>
    </>
  );
}
