import { useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";

/** Guests have no account, so this link is their only way back to the order. */
export function SaveLink({ link }: { link: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Tautan disalin.");
    } catch {
      inputRef.current?.select();
      setMessage("Tautan gagal disalin. Salin sendiri dari kolom di atas.");
    }
  }

  return (
    <section className="flex max-w-xl flex-col gap-3 border border-foreground p-5">
      <h2 className="text-lg font-semibold">Simpan tautan pesanan ini</h2>
      <p>
        Hanya lewat tautan ini Anda bisa membuka pesanan lagi. Jangan bagikan ke
        orang lain, karena alamat Anda ada di dalamnya.
      </p>
      <div className="flex gap-3">
        <Input
          ref={inputRef}
          readOnly
          value={link}
          aria-label="Tautan pesanan"
          onFocus={(event) => event.target.select()}
          className="h-11 md:text-base"
        />
        <Button className="h-11 px-5" onClick={() => void copy()}>
          Salin
        </Button>
      </div>
      <p role="status" className="text-sm empty:hidden">
        {message}
      </p>
    </section>
  );
}
