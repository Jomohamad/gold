/**
 * Server startup hook.
 *
 * Runs once when the Node.js server boots (before any request is served). This
 * is where the production environment guard belongs: it fails the boot with an
 * actionable message instead of letting each request fail later with an opaque
 * 500, and it keeps `next build` free to compile a checkout that has not been
 * given real secrets yet.
 *
 * Next.js calls `register()` only on the server runtime, so nothing here
 * reaches the browser bundle.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { assertSecureEnv } = await import("@/lib/env");

  try {
    assertSecureEnv();
  } catch (error) {
    // Log the full, actionable list of problems, then stop the process. The
    // deployment platform will restart it, which keeps serving traffic with
    // weak or missing admin secrets impossible.
    console.error((error as Error).message);
    throw error;
  }
}