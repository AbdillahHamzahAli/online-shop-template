import { useActionState } from "react";
import { redirect, useRevalidator } from "react-router";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "~/components/ui/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { authClient } from "~/lib/auth/auth-client";
import { hasAdminRole } from "~/lib/auth/auth.server";
import { safeAdminRedirect } from "~/lib/auth/redirect";
import { authContext } from "~/lib/server/context.server";
import type { Route } from "./+types/login";

export async function loader({ request, url, context }: Route.LoaderArgs) {
  const session = await context
    .get(authContext)
    .api.getSession({ headers: request.headers });

  if (hasAdminRole(session?.user.role)) {
    throw redirect(safeAdminRedirect(url.searchParams.get("redirectTo")));
  }
  return { shopperEmail: session?.user.email ?? null };
}

export function meta() {
  return [{ title: "Sign in | Admin" }];
}

export default function Login({ loaderData }: Route.ComponentProps) {
  const { shopperEmail } = loaderData;
  return (
    <main className="mx-auto flex min-h-svh max-w-sm flex-col justify-center p-4">
      <Card>
        {shopperEmail === null ? (
          <SignIn />
        ) : (
          <NotAnAdmin email={shopperEmail} />
        )}
      </Card>
    </main>
  );
}

type SignInState = { email: string; error?: string };

function SignIn() {
  const { revalidate } = useRevalidator();
  const [state, signIn, isPending] = useActionState(
    async (_: SignInState, formData: FormData): Promise<SignInState> => {
      const email = String(formData.get("email"));
      const password = String(formData.get("password"));
      const error = await requestSignIn(email, password);
      // The loader decides what comes next: the admin area or a refusal.
      if (!error) await revalidate();
      return { email, error };
    },
    { email: "" },
  );

  return (
    <>
      <CardHeader>
        <h1 className="text-xl font-semibold">Sign in</h1>
        <CardDescription>Use your store admin account.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={signIn}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                defaultValue={state.email}
                className="h-11 md:h-9"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                className="h-11 md:h-9"
                required
              />
            </Field>
            {!isPending && <FieldError>{state.error}</FieldError>}
            <Button type="submit" className="h-11 md:h-9" disabled={isPending}>
              {isPending ? "Signing in..." : "Sign in"}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </>
  );
}

function NotAnAdmin({ email }: { email: string }) {
  const { revalidate } = useRevalidator();
  const [error, signOut, isPending] = useActionState(async () => {
    const result = await authClient.signOut().catch(() => null);
    if (!result?.data) return "Could not sign out. Try again.";
    await revalidate();
  }, undefined);

  return (
    <>
      <CardHeader>
        <h1 className="text-xl font-semibold">No admin access</h1>
        <CardDescription>
          You are signed in as{" "}
          <span className="font-medium wrap-break-word text-foreground">{email}</span>
          , which is not an admin account. Sign out to use another account.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={signOut} className="flex flex-col gap-4">
          <FieldError>{error}</FieldError>
          <Button type="submit" className="h-11 md:h-9" disabled={isPending}>
            {isPending ? "Signing out..." : "Sign out"}
          </Button>
        </form>
      </CardContent>
    </>
  );
}

/** Sign in and return what to tell the user if it failed. */
async function requestSignIn(email: string, password: string) {
  const result = await authClient.signIn
    .email({ email, password })
    .catch(() => null);
  if (result?.data) return undefined;
  // Only sent when the password is right.
  if (result?.error.code === "BANNED_USER") return "This account is blocked.";

  switch (result?.error.status) {
    case 400: // Malformed email or overlong password.
    case 401:
      return "Incorrect email or password.";
    case 429:
      return "Too many attempts. Wait 10 seconds, then try again.";
    default:
      return "Could not sign in. Check your connection and try again.";
  }
}
