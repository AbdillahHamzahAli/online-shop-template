import { data } from "react-router";

/**
 * For a `clientLoader` or `clientAction` in the store. When the request gets
 * lost, the page stays open with everything the shopper typed, instead of
 * giving way to the error page. The status keeps the loaders from running again.
 */
export async function keepPageWhenOffline<T>(call: () => Promise<T>) {
  try {
    return await call();
  } catch (error) {
    // What `fetch` throws without an answer. Redirects are thrown as well.
    if (!(error instanceof TypeError)) throw error;
    return data(connectionLost, { status: 503 });
  }
}

const connectionLost: {
  ok: false;
  formError: string;
  fieldErrors?: undefined;
} = {
  ok: false,
  formError: "Koneksi terputus. Periksa internet Anda, lalu coba lagi.",
};
