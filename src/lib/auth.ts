/**
 * Accounts (Clerk). The map page signs users in with ClerkJS and sends the
 * session token as `Authorization: Bearer …`; the Worker verifies it here.
 * We keep only Clerk's user id (no name, no e-mail) next to what the user
 * saves. Without the Clerk keys every request is simply anonymous.
 */
import { createClerkClient } from "@clerk/backend";

export const SITE_ORIGIN = "https://1sensedata.com";

interface AuthEnv {
  CLERK_SECRET_KEY?: string;
  CLERK_PUBLISHABLE_KEY?: string;
}

export function authConfigured(env: unknown): boolean {
  const e = env as AuthEnv;
  return Boolean(e.CLERK_SECRET_KEY && e.CLERK_PUBLISHABLE_KEY);
}

/** Clerk user id of a signed-in request, else null. Never throws. */
export async function userIdFrom(request: Request, env: unknown): Promise<string | null> {
  const e = env as AuthEnv;
  if (!e.CLERK_SECRET_KEY || !e.CLERK_PUBLISHABLE_KEY) return null;
  if (!request.headers.get("authorization")) return null;
  try {
    const clerk = createClerkClient({ secretKey: e.CLERK_SECRET_KEY, publishableKey: e.CLERK_PUBLISHABLE_KEY });
    const state = await clerk.authenticateRequest(request, { authorizedParties: [SITE_ORIGIN] });
    if (!state.isAuthenticated) return null;
    return state.toAuth().userId ?? null;
  } catch (err) {
    console.error("auth: verification failed", String(err).slice(0, 160));
    return null;
  }
}

/** Primary e-mail of a Clerk user (to prefill Stripe Checkout), else null.
 * Read on demand; we do not store it. Never throws. */
export async function emailOf(env: unknown, userId: string): Promise<string | null> {
  const e = env as AuthEnv;
  if (!e.CLERK_SECRET_KEY) return null;
  try {
    const u = await createClerkClient({ secretKey: e.CLERK_SECRET_KEY }).users.getUser(userId);
    const primary = u.emailAddresses.find((a) => a.id === u.primaryEmailAddressId) ?? u.emailAddresses[0];
    return primary?.emailAddress ?? null;
  } catch {
    return null;
  }
}

export async function deleteClerkUser(env: unknown, userId: string): Promise<void> {
  const e = env as AuthEnv;
  if (!e.CLERK_SECRET_KEY) throw new Error("Clerk not configured");
  await createClerkClient({ secretKey: e.CLERK_SECRET_KEY }).users.deleteUser(userId);
}
