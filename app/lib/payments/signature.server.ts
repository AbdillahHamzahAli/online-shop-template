// Docs: https://developers.doku.com/get-started-with-doku-api/signature-component/non-snap

const PREFIX = "HMACSHA256=";
const encoder = new TextEncoder();

export type SignedRequest = {
  clientId: string;
  requestId: string;
  /** The Request-Timestamp header, in UTC, e.g. 2026-12-26T15:19:58Z. */
  timestamp: string;
  /** Path of the address that receives the request. */
  target: string;
  /** The body exactly as sent. Leave out for GET. */
  body?: Uint8Array<ArrayBuffer>;
};

/** The value of the Signature header. */
export async function signRequest(secretKey: string, request: SignedRequest) {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await importKey(secretKey),
    await signedText(request),
  );
  return PREFIX + toBase64(signature);
}

/** Whether DOKU signed the request. Compares in constant time. */
export async function isSignatureValid(
  secretKey: string,
  request: SignedRequest,
  signature: string,
): Promise<boolean> {
  if (!signature.startsWith(PREFIX)) return false;
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = Uint8Array.from(atob(signature.slice(PREFIX.length)), (char) =>
      char.charCodeAt(0),
    );
  } catch {
    return false;
  }
  return crypto.subtle.verify(
    "HMAC",
    await importKey(secretKey),
    bytes,
    await signedText(request),
  );
}

async function signedText(request: SignedRequest) {
  const { clientId, requestId, timestamp, target, body } = request;
  const lines = [
    `Client-Id:${clientId}`,
    `Request-Id:${requestId}`,
    `Request-Timestamp:${timestamp}`,
    `Request-Target:${target}`,
  ];
  if (body) {
    const digest = await crypto.subtle.digest("SHA-256", body);
    lines.push(`Digest:${toBase64(digest)}`);
  }
  return encoder.encode(lines.join("\n"));
}

function importKey(secretKey: string) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secretKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function toBase64(buffer: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)));
}
