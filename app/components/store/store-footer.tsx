import { StoreIcon } from "lucide-react";
import { Link, useRouteLoaderData } from "react-router";
import { storeSearch } from "~/lib/store-search";
import type { loader } from "~/routes/store/layout";

const shopLinks = [
  { label: "Beranda", to: "/" },
  { label: "Semua produk", to: "/produk" },
  {
    label: "Harga terendah",
    to: `/produk?${storeSearch({ sort: "termurah" })}`,
  },
  {
    label: "Harga tertinggi",
    to: `/produk?${storeSearch({ sort: "termahal" })}`,
  },
];

export function StoreFooter() {
  // Missing on the error page when the layout itself could not load.
  const data = useRouteLoaderData<typeof loader>("routes/store/layout");
  const categoryLinks = (data?.categories ?? []).map(({ name, slug }) => ({
    label: name,
    to: `/produk?${storeSearch({ categorySlug: slug })}`,
  }));
  return (
    <footer className="dark mt-24 bg-background text-foreground">
      <div className="mx-auto w-full max-w-7xl px-4 pt-16 md:px-8 md:pt-20">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 pb-16 md:grid-cols-4 md:pb-20">
          <FooterLinks title="Belanja" links={shopLinks} />
          {categoryLinks.length > 0 && (
            <FooterLinks title="Kategori" links={categoryLinks} />
          )}
          <StoreIcon
            className="size-5 justify-self-end max-md:hidden md:col-start-4"
            aria-hidden="true"
          />
        </div>
        <p className="border-t pt-6 text-xs text-muted-foreground">
          Hak cipta © {data?.year} Toko Online
        </p>
        <Wordmark />
      </div>
    </footer>
  );
}

type FooterLinksProps = {
  title: string;
  links: { label: string; to: string }[];
};

function FooterLinks({ title, links }: FooterLinksProps) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <h2 className="font-semibold">{title}</h2>
      <ul>
        {links.map(({ label, to }) => (
          <li key={to}>
            <Link
              to={to}
              className="inline-block py-1.5 wrap-anywhere text-muted-foreground transition-colors hover:text-foreground"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The store name across the full width, fading out at the end of the page. */
function Wordmark() {
  return (
    <div aria-hidden="true" className="@container pt-10 select-none">
      <div className="flex h-[11cqw] justify-between overflow-hidden mask-b-from-20% text-[12.4cqw] leading-none font-semibold tracking-tight whitespace-nowrap opacity-20 font-stretch-expanded">
        <StoreIcon className="size-[1em] shrink-0" />
        Toko Online
      </div>
    </div>
  );
}
