import { ArrowLeftIcon } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router";

/** Location state of a product page that was opened from the product list. */
export const FROM_CATALOG = { fromCatalog: true };

/**
 * Goes back in the history when the product list is the previous page, which
 * keeps its filters and scroll position. Otherwise opens the list anew.
 */
export function BackToCatalog() {
  const { state } = useLocation();
  const navigate = useNavigate();
  return (
    <Link
      to="/products"
      aria-label="Back to products"
      title="Back to products"
      onClick={(event) => {
        const opensNewTab = event.metaKey || event.ctrlKey || event.shiftKey;
        if (opensNewTab || !state?.fromCatalog) return;
        event.preventDefault();
        void navigate(-1);
      }}
      className="-ml-3 flex size-11 items-center justify-center self-start rounded-lg hover:bg-muted"
    >
      <ArrowLeftIcon className="size-6" aria-hidden="true" />
    </Link>
  );
}
