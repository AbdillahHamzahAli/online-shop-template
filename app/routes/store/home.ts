import { redirect } from "react-router";

/** The store opens with the product list. */
export function loader() {
  return redirect("/products");
}
