import { useId, useState } from "react";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { slugify } from "~/lib/catalog/slug";

export type FieldErrors = Record<string, string[]> | undefined;

type NameSlugFieldsProps = {
  /** The saved values, when editing. */
  saved?: { name: string; slug: string };
  errors: FieldErrors;
};

/**
 * Suggests a slug while the name of something new is typed. Once a slug is
 * saved or typed, changing the name leaves it alone.
 */
export function NameSlugFields({ saved, errors }: NameSlugFieldsProps) {
  const id = useId();
  const [name, setName] = useState(saved?.name ?? "");
  const [ownSlug, setOwnSlug] = useState(saved?.slug);
  const slug = ownSlug ?? slugify(name);
  const needsSlug = name.trim() !== "" && slug === "";

  return (
    <>
      <Field data-invalid={Boolean(errors?.name)}>
        <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
        <Input
          id={`${id}-name`}
          name="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="off"
          aria-required
          aria-invalid={Boolean(errors?.name)}
          aria-describedby={`${id}-name-error`}
        />
        <FieldError id={`${id}-name-error`}>{errors?.name?.[0]}</FieldError>
      </Field>
      <Field data-invalid={Boolean(errors?.slug)}>
        <FieldLabel htmlFor={`${id}-slug`}>Slug</FieldLabel>
        <Input
          id={`${id}-slug`}
          name="slug"
          value={slug}
          onChange={(event) => setOwnSlug(event.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-required
          aria-invalid={Boolean(errors?.slug)}
          aria-describedby={`${id}-slug-hint ${id}-slug-error`}
        />
        <FieldDescription id={`${id}-slug-hint`}>
          {needsSlug
            ? "Enter a slug with letters a-z or digits."
            : saved
              ? "Used in the web address. Changing it breaks existing links."
              : "Used in the web address."}
        </FieldDescription>
        <FieldError id={`${id}-slug-error`}>{errors?.slug?.[0]}</FieldError>
      </Field>
    </>
  );
}
