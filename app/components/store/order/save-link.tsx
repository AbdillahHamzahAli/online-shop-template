import { useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { OrderCard } from "./order-card";

/** Guests have no account, so this link is their only way back to the order. */
export function SaveLink({ link }: { link: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Link copied.");
    } catch {
      inputRef.current?.select();
      setMessage("The link could not be copied. Copy it from the field above.");
    }
  }

  return (
    <OrderCard title="Save the link to this order">
      <p>
        You can only open this order again with this link. Do not share it,
        because the page shows your address.
      </p>
      <div className="flex w-full gap-3">
        <Input
          ref={inputRef}
          readOnly
          value={link}
          aria-label="Order link"
          onFocus={(event) => event.target.select()}
          className="h-11 md:text-base"
        />
        <Button className="h-11 px-5" onClick={() => void copy()}>
          Copy
        </Button>
      </div>
      <p role="status" className="text-sm empty:hidden">
        {message}
      </p>
    </OrderCard>
  );
}
