const dateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  // Fixed, so the server and the browser give the same text.
  timeZone: "Asia/Jakarta",
});

/** For admins, in WIB, e.g. "27 Dec 2026, 09:30". */
export function formatDateTime(date: Date): string {
  return dateTime.format(date);
}
