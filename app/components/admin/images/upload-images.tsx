import { Loader2Icon, UploadIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { Button } from "~/components/ui/button";
import { FieldError } from "~/components/ui/field";
import { toast } from "~/components/ui/toast";
import type { ActionResult } from "~/lib/form";
import { findSizeProblem } from "./limits";

type Batch = {
  /** Files that are not stored yet. The first one is being sent. */
  waiting: File[];
  total: number;
  stored: number;
  problems: string[];
};

/**
 * Sends one file per request. Ten photos in one request can take most of the
 * memory of a Worker, and one lost connection would lose all of them.
 */
export function UploadImages() {
  const fetcher = useFetcher<ActionResult>();
  const input = useRef<HTMLInputElement>(null);
  const [batch, setBatch] = useState<Batch>({
    waiting: [],
    total: 0,
    stored: 0,
    problems: [],
  });
  const uploading = batch.waiting.length > 0;

  function send(file: File) {
    const formData = new FormData();
    formData.set("intent", "upload");
    formData.set("images[]", file);
    void fetcher.submit(formData, {
      method: "post",
      encType: "multipart/form-data",
    });
  }

  function start(files: File[]) {
    const waiting: File[] = [];
    const problems: string[] = [];
    for (const file of files) {
      const problem = findSizeProblem(file);
      if (problem) problems.push(`${file.name}: ${problem}`);
      else waiting.push(file);
    }
    setBatch({ waiting, total: waiting.length, stored: 0, problems });
    if (waiting.length > 0) send(waiting[0]);
  }

  // Runs when the result of the file being sent has arrived.
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || !uploading) return;
    const result = fetcher.data;
    const [file, ...waiting] = batch.waiting;
    const stored = batch.stored + (result.ok ? 1 : 0);
    const problems = result.ok
      ? batch.problems
      : [
          ...batch.problems,
          ...(result.fieldErrors?.images ?? [
            `${file.name}: ${result.formError ?? "Could not be uploaded."}`,
          ]),
        ];
    setBatch({ ...batch, waiting, stored, problems });
    if (waiting.length > 0) {
      send(waiting[0]);
    } else if (stored > 0) {
      toast.add({
        title: stored === 1 ? "1 image uploaded." : `${stored} images uploaded.`,
        type: "success",
      });
    }
  }, [fetcher.state, fetcher.data]);

  return (
    <div className="flex flex-col items-start gap-2">
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        multiple
        hidden
        onChange={(event) => {
          start([...(event.target.files ?? [])]);
          // Lets the same file be chosen again after a failure.
          event.target.value = "";
        }}
      />
      <Button
        className="max-md:h-11 data-disabled:opacity-50"
        disabled={uploading}
        focusableWhenDisabled
        onClick={() => input.current?.click()}
      >
        {uploading ? (
          <Loader2Icon className="animate-spin" aria-hidden="true" />
        ) : (
          <UploadIcon aria-hidden="true" />
        )}
        {uploading ? "Uploading..." : "Upload images"}
      </Button>
      <p role="status" className="text-sm text-muted-foreground">
        {uploading
          ? `Uploading ${batch.total - batch.waiting.length + 1} of ${batch.total}. Keep this page open.`
          : "JPEG, PNG, WebP, or AVIF, up to 5 MB each."}
      </p>
      {batch.problems.length > 0 && (
        <FieldError className="wrap-anywhere">
          <p className="font-medium">Not uploaded:</p>
          <ul className="ml-4 list-disc">
            {batch.problems.map((problem, index) => (
              <li key={index}>{problem}</li>
            ))}
          </ul>
        </FieldError>
      )}
    </div>
  );
}
