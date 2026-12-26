import { data } from "react-router";

/** Any unknown address. The store layout shows the message. */
export function loader() {
  throw data(null, { status: 404 });
}

// Without a component this would be a resource route, outside the layout.
export default function NotFound() {
  return null;
}
