import { Loader2Icon, UploadIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { Button } from "~/components/ui/button";
import { FieldError } from "~/components/ui/field";
import { toast } from "~/components/ui/toast";
import { cn } from "~/lib/utils";
import type { ActionResult } from "~/lib/form";
import { findSizeProblem } from "./limits";
import { type IncomingFiles, useIncomingFiles } from "./use-incoming-files";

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

  /** Files that arrive during an upload join the end of the queue. */
  function add({ files, folderNames }: IncomingFiles) {
    const accepted: File[] = [];
    const problems = folderNames.map(
      (name) => `${name}: This is a folder. Add the images inside it instead.`,
    );
    for (const file of files) {
      const problem = findSizeProblem(file);
      if (problem) problems.push(`${file.name}: ${problem}`);
      else accepted.push(file);
    }
    const current = uploading
      ? batch
      : { waiting: [], total: 0, stored: 0, problems: [] };
    setBatch({
      ...current,
      waiting: [...current.waiting, ...accepted],
      total: current.total + accepted.length,
      problems: [...current.problems, ...problems],
    });
    if (!uploading && accepted.length > 0) send(accepted[0]);
  }

  const isDragging = useIncomingFiles(add);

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
        title: stored === 1 ? "1 image uploaded" : `${stored} images uploaded`,
        type: "success",
      });
    }
  }, [fetcher.state, fetcher.data]);

  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(
          "flex flex-col items-center gap-2 rounded-lg border border-dashed border-input p-6 text-center transition-colors",
          isDragging && "border-ring bg-muted",
        )}
      >
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          multiple
          hidden
          onChange={(event) => {
            add({ files: [...(event.target.files ?? [])], folderNames: [] });
            // Lets the same file be chosen again after a failure.
            event.target.value = "";
          }}
        />
        <Button
          className="max-md:h-11"
          onClick={() => input.current?.click()}
        >
          <UploadIcon aria-hidden="true" />
          Upload images
        </Button>
        <p className="text-sm pointer-coarse:hidden">
          {isDragging
            ? "Drop the images to upload them"
            : "or drop images anywhere on this page, or paste them"}
        </p>
        <p
          role="status"
          className="flex items-center gap-1.5 text-sm text-muted-foreground"
        >
          {uploading && (
            <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
          )}
          {uploading
            ? `Uploading ${batch.total - batch.waiting.length + 1} of ${batch.total}. Keep this page open.`
            : "JPEG, PNG, WebP, or AVIF, up to 5 MB each."}
        </p>
      </div>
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
