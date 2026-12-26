/** Shared by the browser, which checks before sending, and the server. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGES_PER_REQUEST = 10;
export const MAX_ALT_LENGTH = 250;

/** Why a file cannot be uploaded because of its size, if there is a reason. */
export function findSizeProblem(file: File): string | undefined {
  if (file.size === 0) return "The file is empty.";
  if (file.size > MAX_IMAGE_BYTES) return "The file is larger than 5 MB.";
}
