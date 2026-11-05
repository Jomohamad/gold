// Cross-platform launcher for the security integration harness.
//
// Jiti is only a dev dependency of the surrounding toolchain, but it is the one
// available loader that understands the project's `@/…` TypeScript aliases
// without booting Next.js. Enabling `tsconfigPaths` lets the harness import the
// exact application modules the routes use.

import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, {
  tsconfigPaths: true,
  interopDefault: true,
});

await jiti.import("./test-security.ts");
