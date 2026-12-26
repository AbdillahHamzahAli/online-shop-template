/** Readable DOKU channel, e.g. "Virtual Account BCA" for VIRTUAL_ACCOUNT_BCA. */
export function channelName(channel: string): string {
  return channel
    .split("_")
    .map((word) =>
      word.length <= 4 && word !== "CARD"
        ? word
        : word[0] + word.slice(1).toLowerCase(),
    )
    .join(" ");
}
