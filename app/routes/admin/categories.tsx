import { PencilIcon, PlusIcon, TagsIcon, Trash2Icon } from "lucide-react";
import { data, Link } from "react-router";
import { CategoryDialog } from "~/components/admin/catalog/category-dialog";
import { ConfirmDelete } from "~/components/admin/catalog/confirm-delete";
import { Button } from "~/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { toast } from "~/components/ui/toast";
import {
  categoryForm,
  type CategoryListItem,
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from "~/lib/catalog/categories.server";
import { type ActionResult, parseForm } from "~/lib/form";
import { dbContext } from "~/lib/server/context.server";
import { requireUuid } from "~/lib/server/params.server";
import { logRefusal } from "~/lib/server/log.server";
import type { Route } from "./+types/categories";

export async function loader({ context }: Route.LoaderArgs) {
  return { categories: await listCategories(context.get(dbContext)) };
}

export async function action({
  request,
  context,
}: Route.ActionArgs): Promise<ActionResult> {
  const db = context.get(dbContext);
  const formData = await request.formData();
  const categoryId = () => requireUuid(String(formData.get("categoryId")));

  switch (formData.get("intent")) {
    case "create": {
      const form = parseForm(categoryForm, formData);
      return form.ok ? logRefusal(createCategory(db, form.data)) : form;
    }
    case "update": {
      const form = parseForm(categoryForm, formData);
      return form.ok
        ? logRefusal(updateCategory(db, categoryId(), form.data))
        : form;
    }
    case "delete":
      return logRefusal(deleteCategory(db, categoryId()));
    default:
      throw data(null, { status: 400, statusText: "Bad Request" });
  }
}

export async function clientAction({ serverAction }: Route.ClientActionArgs) {
  const result = await serverAction();
  if (result.ok) toast.add({ title: result.message, type: "success" });
  return result;
}

export function meta() {
  return [{ title: "Categories | Admin" }];
}

export default function Categories({ loaderData }: Route.ComponentProps) {
  const { categories } = loaderData;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Categories</h1>
        <CategoryDialog
          trigger={
            <Button size="lg">
              <PlusIcon aria-hidden="true" />
              New category
            </Button>
          }
        />
      </div>
      {categories.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TagsIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>No categories yet</EmptyTitle>
            <EmptyDescription>
              Categories help shoppers find products.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Name</TableHead>
                <TableHead className="text-right">Products</TableHead>
                <TableHead className="w-0 pr-4">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {categories.map((category) => (
                <CategoryRow key={category.id} category={category} />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

function CategoryRow({ category }: { category: CategoryListItem }) {
  const { id, name, slug, productCount } = category;
  return (
    <TableRow>
      <TableCell className="pl-4 whitespace-normal wrap-anywhere">
        <div className="font-medium">{name}</div>
        <div className="text-muted-foreground">{slug}</div>
      </TableCell>
      <TableCell className="text-right tabular-nums">
        <Link
          to={`/admin/products?category=${id}`}
          aria-label={`${productCount} products in ${name}`}
          className="underline-offset-4 hover:underline"
        >
          {productCount}
        </Link>
      </TableCell>
      <TableCell className="pr-4">
        <div className="flex justify-end gap-1">
          <CategoryDialog
            category={category}
            trigger={
              <Button
                variant="ghost"
                size="icon-lg"
                aria-label={`Edit ${name}`}
              >
                <PencilIcon aria-hidden="true" />
              </Button>
            }
          />
          <ConfirmDelete
            title={`Delete ${name}?`}
            description={describeDelete(productCount)}
            trigger={
              <Button
                variant="ghost"
                size="icon-lg"
                aria-label={`Delete ${name}`}
              >
                <Trash2Icon aria-hidden="true" />
              </Button>
            }
          >
            <input type="hidden" name="categoryId" value={id} />
          </ConfirmDelete>
        </div>
      </TableCell>
    </TableRow>
  );
}

function describeDelete(productCount: number) {
  if (productCount === 0) return "No products use this category.";
  return productCount === 1
    ? "1 product becomes uncategorised. It is not deleted."
    : `${productCount} products become uncategorised. They are not deleted.`;
}
