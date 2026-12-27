import { useId } from "react";
import { Field, FieldError, FieldLabel } from "~/components/ui/field";
import {
  NativeSelect,
  NativeSelectOption,
} from "~/components/ui/native-select";
import { Textarea } from "~/components/ui/textarea";
import type { CategoryListItem } from "~/lib/catalog/categories.server";
import type { AdminProduct } from "~/lib/catalog/use-product";
import { type FieldErrors, NameSlugFields } from "./name-slug-fields";

type ProductFieldsProps = {
  /** The saved product, when editing. */
  product?: AdminProduct;
  categories: CategoryListItem[];
  errors: FieldErrors;
};

export function ProductFields({
  product,
  categories,
  errors,
}: ProductFieldsProps) {
  const id = useId();
  return (
    <>
      <NameSlugFields saved={product} errors={errors} />
      <Field data-invalid={Boolean(errors?.categoryId)}>
        <FieldLabel htmlFor={`${id}-category`}>Category</FieldLabel>
        <NativeSelect
          id={`${id}-category`}
          name="categoryId"
          defaultValue={product?.categoryId ?? ""}
          aria-invalid={Boolean(errors?.categoryId)}
          aria-describedby={`${id}-category-error`}
        >
          <NativeSelectOption value="">No category</NativeSelectOption>
          {categories.map((category) => (
            <NativeSelectOption key={category.id} value={category.id}>
              {category.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <FieldError id={`${id}-category-error`}>
          {errors?.categoryId?.[0]}
        </FieldError>
      </Field>
      <Field data-invalid={Boolean(errors?.description)}>
        <FieldLabel htmlFor={`${id}-description`}>Description</FieldLabel>
        <Textarea
          id={`${id}-description`}
          name="description"
          defaultValue={product?.description}
          rows={6}
          aria-invalid={Boolean(errors?.description)}
          aria-describedby={`${id}-description-error`}
        />
        <FieldError id={`${id}-description-error`}>
          {errors?.description?.[0]}
        </FieldError>
      </Field>
    </>
  );
}
