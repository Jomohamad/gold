// Cross-platform launcher for the production-improvements harness. Jiti resolves
// the project's `@/` TypeScript aliases without booting Next.js.
//
// Run with: npm run test:improvements

import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, {
  tsconfigPaths: true,
  interopDefault: true,
});

await jiti.import("./test-improvements.ts");
