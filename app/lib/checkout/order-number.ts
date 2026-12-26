/** Without 0, O, 1, I, and L, which look alike when read out or retyped. */
const LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const RANDOM_LENGTH = 7;

const storeDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "2-digit",
  month: "2-digit",
  day: "2-digit",
});

/** The date in the store and random letters, e.g. "TO261226K7MP4QX". */
export function createOrderNumber(now: Date): string {
  const random = Array.from(
    crypto.getRandomValues(new Uint32Array(RANDOM_LENGTH)),
    (value) => LETTERS[value % LETTERS.length],
  );
  return `TO${storeDate.format(now).replace(/\D/g, "")}${random.join("")}`;
}
