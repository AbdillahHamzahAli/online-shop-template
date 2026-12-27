import { createHash, createHmac } from "node:crypto";
import { expect, it } from "vitest";
import { isSignatureValid, signRequest } from "~/lib/payments/signature.server";

const secret = "test-secret";
const body = new TextEncoder().encode('{"order":{"amount":1000}}');
const request = {
  clientId: "MCH-0001-10791114622547",
  requestId: "cc682442-6c22-493e-8121-b9ef6b3fa728",
  timestamp: "2020-08-11T08:45:42Z",
  target: "/api/doku/notifications",
  body,
};

/** Written out by hand, following DOKU's documentation. */
function expected(withDigest: boolean) {
  const digest = createHash("sha256").update(body).digest("base64");
  const text =
    "Client-Id:MCH-0001-10791114622547\n" +
    "Request-Id:cc682442-6c22-493e-8121-b9ef6b3fa728\n" +
    "Request-Timestamp:2020-08-11T08:45:42Z\n" +
    "Request-Target:/api/doku/notifications" +
    (withDigest ? `\nDigest:${digest}` : "");
  const hmac = createHmac("sha256", secret).update(text).digest("base64");
  return `HMACSHA256=${hmac}`;
}

it("signs POST with a digest of the body and GET without", async () => {
  expect(await signRequest(secret, request)).toBe(expected(true));
  expect(await signRequest(secret, { ...request, body: undefined })).toBe(
    expected(false),
  );
});

it("accepts only a signature of exactly this request", async () => {
  const signature = expected(true);
  expect(await isSignatureValid(secret, request, signature)).toBe(true);
  // One of DOKU's samples leaves out the padding.
  expect(
    await isSignatureValid(secret, request, signature.replace(/=$/, "")),
  ).toBe(true);

  const other = new TextEncoder().encode('{"order":{"amount":1}}');
  for (const [key, changed, value] of [
    ["another-secret", request, signature],
    [secret, { ...request, body: other }, signature],
    [secret, { ...request, target: "/other" }, signature],
    [secret, { ...request, timestamp: "2020-08-11T08:45:43Z" }, signature],
    [secret, request, signature.slice("HMACSHA256=".length)],
    [secret, request, "HMACSHA256="],
    [secret, request, "HMACSHA256=not base64!"],
    [secret, request, ""],
  ] as const) {
    expect(await isSignatureValid(key, changed, value)).toBe(false);
  }
});
