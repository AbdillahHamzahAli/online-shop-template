import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { ErrorCode } from "~/components/error-code";
import { ErrorCodeContext, watchErrorCodes } from "~/lib/error-code";

const ID = "9b1c4e02-5d1f-4c7a-8e21-0f6b7a3c9d10";

afterEach(() => vi.unstubAllGlobals());

it("shows the code of a failed request, and nothing without one", () => {
  const render = (code?: string) =>
    renderToStaticMarkup(
      <ErrorCodeContext value={() => code}>
        <ErrorCode error={null} />
      </ErrorCodeContext>,
    );
  expect(render("9b1c4e02")).toContain("9b1c4e02");
  expect(render()).toBe("");
});

it("remembers the code only while the last page data failed", async () => {
  let status = 500;
  const answer = async () =>
    new Response(null, { status, headers: { "X-Trace-Id": ID } });
  const browser: { fetch: typeof fetch; errorCode?: string } = { fetch: answer };
  vi.stubGlobal("window", browser);
  watchErrorCodes();

  await browser.fetch("http://shop.test/orders/1/tracking");
  expect(browser.errorCode).toBeUndefined();
  await browser.fetch(new URL("http://shop.test/cart.data?_routes=a"));
  expect(browser.errorCode).toBe("9b1c4e02");
  status = 404;
  await browser.fetch("http://shop.test/none.data");
  expect(browser.errorCode).toBeUndefined();
});
