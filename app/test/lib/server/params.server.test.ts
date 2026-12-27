import { expect, it } from "vitest";
import { requireUuid } from "~/lib/server/params.server";

it("returns a valid UUID", () => {
  const id = "0b5f3c9e-6d1a-4c55-9a36-0f4f2f7d8a11";
  expect(requireUuid(id)).toBe(id);
});

it.each([undefined, "", "new", "0b5f3c9e-6d1a-4c55-9a36"])(
  "throws a 404 for %j",
  (value) => {
    expect(() => requireUuid(value)).toThrow(
      expect.objectContaining({ init: expect.objectContaining({ status: 404 }) }),
    );
  },
);
