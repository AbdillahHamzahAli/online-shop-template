// Create an admin account, or promote an existing one: bun run admin:create
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { Client } from "pg";
import { z } from "zod";
import { createDb, type Db } from "~/db/client.server";
import { user } from "~/db/schema";
import { createAuth, hasAdminRole } from "~/lib/auth/auth.server";

/** A failure whose message is safe and useful to show. */
class ExpectedError extends Error {}

const Name = z.string().trim().min(1, "Enter a name.");
const Email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email."));
const Password = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(128, "Use at most 128 characters.");

let echo = true;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (echo) process.stdout.write(chunk);
    done();
  },
});
const terminal = createInterface({
  input: process.stdin,
  output,
  terminal: true,
  // Otherwise the up arrow would bring the password back at a later question.
  historySize: 0,
});
const cancelled = new Promise<never>((_, reject) => {
  // Ctrl+C and Ctrl+D both close it.
  terminal.once("close", () => reject(new ExpectedError("\nCancelled.")));
});
cancelled.catch(() => {});

function ask(question: string) {
  return Promise.race([terminal.question(question), cancelled]);
}

async function askHidden(question: string) {
  process.stdout.write(question);
  echo = false;
  try {
    return await ask("");
  } finally {
    echo = true;
    process.stdout.write("\n");
  }
}

async function askValid(
  schema: z.ZodType<string>,
  question: string,
  read = ask,
): Promise<string> {
  for (;;) {
    const result = schema.safeParse(await read(question));
    if (result.success) return result.data;
    console.log(result.error.issues[0].message);
  }
}

async function askNewPassword() {
  for (;;) {
    const password = await askValid(
      Password,
      "Password (hidden, at least 8 characters): ",
      askHidden,
    );
    if ((await askHidden("Repeat the password: ")) === password) return password;
    console.log("The passwords do not match.");
  }
}

async function confirm(question: string) {
  const answer = await ask(`${question} [y/N] `);
  if (!/^y(es)?$/i.test(answer.trim())) throw new ExpectedError("Cancelled.");
}

function readConnectionString() {
  const connectionString =
    process.env.DATABASE_URL ||
    process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE;
  if (!connectionString) {
    throw new ExpectedError(
      "Set DATABASE_URL, or the local Hyperdrive variable in .env.",
    );
  }
  return connectionString;
}

/** The host and database that `pg` will really use. Does not connect. */
function describeTarget(connectionString: string) {
  try {
    const { host, port, database } = new Client({ connectionString });
    return `${database} on ${host}:${port}`;
  } catch {
    throw new ExpectedError("The database URL is not valid.");
  }
}

async function createOrPromoteAdmin(db: Db) {
  const email = await askValid(Email, "Email: ");
  const [existing] = await db.select().from(user).where(eq(user.email, email));

  if (existing && hasAdminRole(existing.role)) {
    console.log(`${email} is already an admin. Nothing changed.`);
    return;
  }
  if (existing) {
    console.log(
      `${email} already has an account, named "${existing.name}".\n` +
        "Promoting it keeps its current password, which this script cannot change.\n" +
        "Anyone can sign up with any email, so only continue if you know that password.",
    );
    await confirm("Make this account an admin?");
    await db.update(user).set({ role: "admin" }).where(eq(user.id, existing.id));
    console.log(`${email} is now an admin. Sign in with its current password.`);
    return;
  }

  const name = await askValid(Name, "Name: ");
  const password = await askNewPassword();
  // Better Auth saves the user and the password separately. Together in one
  // transaction, a failure cannot leave an admin without a password.
  await db.transaction(async (tx) => {
    const auth = createAuth({
      db: tx as unknown as Db,
      // Required, but creating a user signs nothing and builds no links.
      secret: "admin-creation-only-not-a-real-secret",
      baseURL: "http://localhost",
    });
    // Without request headers this is a trusted server call, not an API request.
    await auth.api.createUser({
      body: { name, email, password, role: "admin" },
    });
  });
  console.log(`Created the admin ${email}. Sign in at /admin/login.`);
}

async function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new ExpectedError("Run this in an interactive terminal.");
  }
  const connectionString = readConnectionString();
  console.log(`Database: ${describeTarget(connectionString)}`);
  await confirm("Create or promote an admin in this database?");

  const db = createDb(connectionString);
  // A connection that drops while a question is open is replaced by the next
  // query. Without a listener it would end the script.
  db.$client.on("error", () => {});
  try {
    await createOrPromoteAdmin(db);
  } finally {
    await db.$client.end();
  }
}

/**
 * Never print an unexpected error as is: Drizzle puts the query parameters in
 * the message, password hash included, and `pg` the database user.
 */
function describeError(error: unknown) {
  if (error instanceof ExpectedError || error instanceof APIError) {
    return error.message;
  }
  let code: unknown;
  for (let e = error; e instanceof Error; e = e.cause) {
    if ("code" in e) code = e.code;
  }
  switch (code) {
    case "28P01":
    case "28000":
      return "The database refused the user name or password in its URL.";
    case "42P01":
    case "42703":
      return "The database is not up to date. Run `bun run db:migrate` first.";
    case "ECONNREFUSED":
    case "ENOTFOUND":
    case "ETIMEDOUT":
      return "Could not reach the database.";
    default:
      return `Unexpected error${code ? ` (${code})` : ""}. No admin was created.`;
  }
}

try {
  await main();
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
} finally {
  terminal.close();
}
