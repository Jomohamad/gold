/**
 * Startup environment validation.
 *
 * In production these checks are fatal: booting with a missing, too-short or
 * example/default secret is worse than not booting at all, because it silently
 * makes the whole admin surface guessable. In development they only warn, so
 * `npm run dev` keeps working with the example values.
 */

const IS_PRODUCTION = process.env.NODE_ENV === "production";

/**
 * `next build` executes with NODE_ENV=production, so NODE_ENV alone cannot tell
 * a deployable production server from a local build. Next.js exports the phase
 * it is running in, which lets the check stay fatal where it matters (serving
 * traffic) while still allowing a local `npm run build` to type-check a
 * checkout that has not been given real secrets yet.
 */
const PHASE_PRODUCTION_BUILD = "phase-production-build";
const IS_BUILD_PHASE = process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD;

/** True only when real requests will be served with this configuration. */
const ENFORCES_ENV = IS_PRODUCTION && !IS_BUILD_PHASE;

/** Values shipped in .env.example. Deploying with these is a hard failure. */
export const INSECURE_DEFAULTS: Readonly<Record<string, string>> = Object.freeze({
  JWT_SECRET: "your-super-secret-jwt-key-change-in-production",
  ADMIN_PASSWORD: "admin123",
  ADMIN_SECOND_PASSWORD: "admin123",
  TURSO_AUTH_TOKEN: "",
});

/**
 * Minimum acceptable length per secret.
 *
 * `JWT_SECRET` is machine-generated, so a high bar costs nothing. Admin
 * passwords are typed by a human, so 12 characters is the floor: long enough to
 * make trivial guesses pointless, short enough that a real passphrase is not
 * rejected. Example values are rejected outright at any length.
 */
export const MIN_SECRET_LENGTH: Readonly<Record<string, number>> = Object.freeze({
  JWT_SECRET: 32,
  ADMIN_PASSWORD: 12,
  ADMIN_SECOND_PASSWORD: 12,
});

function isWeak(value: string | undefined, name: string): string | null {
  if (!value || value.trim().length === 0) return `${name} is missing or empty`;

  const insecureDefault = INSECURE_DEFAULTS[name];
  if (insecureDefault !== undefined && value === insecureDefault) {
    return `${name} is still set to the example value from .env.example`;
  }

  const min = MIN_SECRET_LENGTH[name] ?? 12;
  if (value.trim().length < min) {
    return `${name} is too short (minimum ${min} characters)`;
  }

  return null;
}

export interface SecretCheck {
  name: string;
  problem: string;
}

/**
 * Validates the secrets that guard admin authentication.
 * Returns every problem found instead of throwing on the first one, so a
 * misconfigured deploy reports all of them at once.
 */
export function collectSecretProblems(
  env: NodeJS.ProcessEnv = process.env,
  isProd: boolean = ENFORCES_ENV
): SecretCheck[] {
  const problems: SecretCheck[] = [];

  const jwt = isWeak(env.JWT_SECRET, "JWT_SECRET");
  if (jwt) problems.push({ name: "JWT_SECRET", problem: jwt });

  if (isProd) {
    const admin = isWeak(env.ADMIN_PASSWORD, "ADMIN_PASSWORD");
    if (admin) problems.push({ name: "ADMIN_PASSWORD", problem: admin });

    // Human verification is a server-side gate. Leaving the secret empty makes
    // every protected flow skip verification, so it is required in production.
    if (!env.TURNSTILE_SECRET_KEY || env.TURNSTILE_SECRET_KEY.trim().length === 0) {
      problems.push({
        name: "TURNSTILE_SECRET_KEY",
        problem: "is required in production (otherwise bot verification is skipped)",
      });
    }

    // TOTP secrets are encrypted at rest with this key and the OWNER admin is
    // mandatory 2FA, so the key must exist or authentication cannot be trusted.
    if (!env.ADMIN_MFA_SECRET_KEY || env.ADMIN_MFA_SECRET_KEY.trim().length === 0) {
      problems.push({
        name: "ADMIN_MFA_SECRET_KEY",
        problem:
          "is required in production (auth secrets are encrypted at rest with it)",
      });
    }

    // ADMIN_SECOND_PASSWORD is deliberately NOT reported here. It is an optional
    // legacy fallback for the second account, which is normally configured from
    // Admin → Security, so failing startup on it would lock the OWNER out of the
    // site entirely. Its strength is enforced for that one account at login in
    // `checkAdminCredentials`, which refuses an example value or a password that
    // does not meet the policy without affecting the owner's own sign-in.
  }

  return problems;
}

/**
 * Throws when a required secret is missing, too short, or still set to the
 * example value, in any context that will serve real traffic: the production
 * server and the production build running on a deploy host.
 *
 * A local `next build` only warns, so a fresh checkout can be compiled before
 * secrets are provisioned. Development always only warns.
 */
export function assertSecureEnv(
  env: NodeJS.ProcessEnv = process.env,
  isProd: boolean = ENFORCES_ENV
): void {
  const problems = collectSecretProblems(env, isProd);

  if (problems.length === 0) return;

  const details = problems.map((p) => `  - ${p.name} ${p.problem}`).join("\n");

  if (!isProd) {
    console.warn(
      `[env] Insecure environment configuration detected (not enforced here):\n${details}`
    );
    return;
  }

  throw new Error(
    `Refusing to start in production with an insecure environment:\n${details}\n\n` +
      "Set strong, unique values in the deployment environment. " +
      "See .env.example for the required variables."
  );
}

/**
 * Human-readable list of the current configuration problems, for endpoints that
 * want to report a misconfiguration instead of crashing at import time.
 */
export function describeSecretProblems(
  env: NodeJS.ProcessEnv = process.env,
  isProd: boolean = ENFORCES_ENV
): string[] {
  return collectSecretProblems(env, isProd).map((p) => `${p.name} ${p.problem}`);
}
