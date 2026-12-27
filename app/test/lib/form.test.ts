import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseForm } from "~/lib/form";

const schema = z
  .object({
    name: z.string().trim().min(1, "Enter a name"),
    price: z.coerce.number().int(),
    tags: z.array(z.string().min(1, "Enter a tag")).default([]),
  })
  .refine((v) => v.name !== "taken", "This name is taken");

function form(...entries: [string, string][]) {
  const formData = new FormData();
  for (const [name, value] of entries) formData.append(name, value);
  return formData;
}

describe("parseForm", () => {
  it("returns the parsed data", () => {
    expect(
      parseForm(schema, form(["name", " Shirt "], ["price", "5000"])),
    ).toEqual({ ok: true, data: { name: "Shirt", price: 5000, tags: [] } });
  });

  it("reads [] fields as arrays, even with a single value", () => {
    const one = form(["name", "a"], ["price", "1"], ["tags[]", "x"]);
    expect(parseForm(schema, one)).toMatchObject({ data: { tags: ["x"] } });
    one.append("tags[]", "y");
    expect(parseForm(schema, one)).toMatchObject({
      data: { tags: ["x", "y"] },
    });
  });

  it("reports errors by field, including those inside a list", () => {
    expect(
      parseForm(schema, form(["name", ""], ["price", "1"], ["tags[]", ""])),
    ).toMatchObject({
      ok: false,
      fieldErrors: { name: ["Enter a name"], tags: ["Enter a tag"] },
    });
  });

  it("reports an error about the whole form as formError", () => {
    expect(
      parseForm(schema, form(["name", "taken"], ["price", "1"])),
    ).toMatchObject({ ok: false, formError: "This name is taken" });
  });
});
