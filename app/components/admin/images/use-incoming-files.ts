import { useEffect, useEffectEvent, useState } from "react";

export type IncomingFiles = { files: File[]; folderNames: string[] };

/**
 * Receives files that are dropped anywhere on the page or pasted. The whole
 * page is the target because a browser opens a file that misses a smaller one,
 * which would leave the page and stop the uploads.
 *
 * Returns whether files are being dragged over the page.
 */
export function useIncomingFiles(
  onFiles: (incoming: IncomingFiles) => void,
): boolean {
  const [isDragging, setIsDragging] = useState(false);
  const receive = useEffectEvent(onFiles);

  useEffect(() => {
    // Dragging an image of the page itself also carries a file.
    let startedHere = false;
    const hasNewFiles = (event: DragEvent) =>
      !startedHere && event.dataTransfer?.types.includes("Files");

    const listeners = new AbortController();
    const { signal } = listeners;
    addEventListener("dragstart", () => (startedHere = true), { signal });
    addEventListener("dragend", () => (startedHere = false), { signal });
    addEventListener(
      "dragover",
      (event) => {
        if (!hasNewFiles(event)) return;
        event.preventDefault();
        setIsDragging(true);
      },
      { signal },
    );
    addEventListener(
      "dragleave",
      // Without a related target, the pointer left the window.
      (event) => event.relatedTarget === null && setIsDragging(false),
      { signal },
    );
    addEventListener(
      "drop",
      (event) => {
        setIsDragging(false);
        if (!hasNewFiles(event)) return;
        event.preventDefault();
        receive(readDrop(event.dataTransfer!));
      },
      { signal },
    );
    addEventListener(
      "paste",
      (event) => {
        const { clipboardData, target } = event;
        if (!clipboardData?.files.length) return;
        // Office programs copy text together with a picture of it.
        const isTyping =
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement;
        if (isTyping && clipboardData.getData("text/plain")) return;
        event.preventDefault();
        receive({ files: [...clipboardData.files], folderNames: [] });
      },
      { signal },
    );
    return () => listeners.abort();
  }, []);

  return isDragging;
}

/** A folder also arrives as a file, but reading it fails. */
function readDrop({ items }: DataTransfer): IncomingFiles {
  const files: File[] = [];
  const folderNames: string[] = [];
  for (const item of items) {
    const file = item.getAsFile();
    if (!file) continue;
    if (item.webkitGetAsEntry()?.isDirectory) folderNames.push(file.name);
    else files.push(file);
  }
  return { files, folderNames };
}
