import { SearchIcon, StoreIcon } from "lucide-react";
import { Form, Link, useSearchParams } from "react-router";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { StoreFooter } from "./store-footer";

/** The frame of every store page, including error pages. */
export function StoreShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="store flex min-h-dvh flex-col bg-background text-foreground">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-background focus:p-4"
      >
        Langsung ke isi halaman
      </a>
      <header className="dark bg-background text-foreground">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-8 gap-y-3 px-4 py-4 md:px-8">
          <Link
            to="/"
            className="flex items-center gap-2 text-lg font-semibold font-stretch-expanded"
          >
            <StoreIcon className="size-5" aria-hidden="true" />
            Toko Online
          </Link>
          <SearchForm />
          <Link
            to="/produk"
            className="ml-auto py-2 text-sm underline-offset-4 hover:underline"
          >
            Semua produk
          </Link>
        </div>
      </header>
      <main id="content" className="flex flex-1 flex-col">
        {children}
      </main>
      <StoreFooter />
    </div>
  );
}

function SearchForm() {
  const [searchParams] = useSearchParams();
  const q = searchParams.get("q") ?? "";
  return (
    <Form
      action="/produk"
      role="search"
      className="flex flex-1 gap-2 max-md:order-last max-md:basis-full md:max-w-md"
    >
      <Input
        // Shows the search of the current page after going back or forward.
        key={q}
        type="search"
        name="q"
        defaultValue={q}
        maxLength={100}
        aria-label="Cari produk"
        placeholder="Cari produk"
        className="h-10"
      />
      <Button type="submit" className="size-10" aria-label="Cari">
        <SearchIcon aria-hidden="true" />
      </Button>
    </Form>
  );
}
