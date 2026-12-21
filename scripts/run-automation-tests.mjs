// Cross-platform launcher for the Automation Center harness.
//
// Jiti resolves the project's `@/` TypeScript aliases without booting
// Next.js, exactly like the security/improvements/pricing launchers.

import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, {
  tsconfigPaths: true,
  interopDefault: true,
});

await jiti.import("./test-automation.ts");
