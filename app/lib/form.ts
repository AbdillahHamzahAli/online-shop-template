import { z } from "zod";
import { logValidation } from "~/lib/server/log.server";

/** What every admin action returns. Expected failures are returned, not thrown. */
export type ActionResult =
  | { ok: true; message?: string }
  | {
      ok: false;
      formError?: string;
      fieldErrors?: Record<string, string[]>;
    };

type ActionFailure = Extract<ActionResult, { ok: false }>;

/**
 * Validate a submitted form. On failure the result is an `ActionResult`, so an
 * action can return it as is.
 *
 * A field whose name ends in `[]` is always an array, without the suffix in the
 * parsed data and in `fieldErrors`. For any other repeated field the last value
 * wins.
 */
export function parseForm<S extends z.ZodType>(
  schema: S,
  formData: FormData,
): { ok: true; data: z.output<S> } | ActionFailure {
  const values = Object.fromEntries(
    [...new Set(formData.keys())].map((name) =>
      name.endsWith("[]")
        ? [name.slice(0, -2), formData.getAll(name)]
        : [name, formData.getAll(name).at(-1)],
    ),
  );
  const result = schema.safeParse(values);
  if (result.success) {
    logValidation();
    return { ok: true, data: result.data };
  }

  const { formErrors, fieldErrors } = z.flattenError(result.error);
  const failure = {
    ok: false as const,
    formError: formErrors[0],
    fieldErrors: fieldErrors as Record<string, string[]>,
  };
  logValidation(failure);
  return failure;
}
