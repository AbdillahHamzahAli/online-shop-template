import { CopyIcon } from "lucide-react";
import { Button } from "~/components/ui/button";
import { toast } from "~/components/ui/toast";

type CopyButtonProps = {
  text: string;
  /** What is copied, e.g. "address". */
  what: string;
};

export function CopyButton({ text, what }: CopyButtonProps) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.add({ title: `Copied the ${what}`, type: "success" });
    } catch {
      toast.add({
        title: `Could not copy the ${what}. Select it and copy it by hand.`,
        type: "error",
      });
    }
  }
  return (
    <Button
      type="button"
      variant="outline"
      className="max-md:h-11"
      aria-label={`Copy the ${what}`}
      onClick={copy}
    >
      <CopyIcon aria-hidden="true" />
      Copy
    </Button>
  );
}
