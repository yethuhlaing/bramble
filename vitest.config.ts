import { defineConfig } from "vitest/config";

/**
 * Vitest, chosen for native ESM and TypeScript support — which this workspace
 * already requires — and for a watch mode fast enough to run continuously.
 */
export default defineConfig({
    test: {
        include: ["packages/**/*.test.ts", "apps/**/*.test.ts"],
        exclude: ["**/node_modules/**", "**/.next/**"],
        globalSetup: ["./vitest.globalSetup.ts"],
        setupFiles: ["./vitest.setup.ts"],
        // Tests share one real Postgres, so they do not run concurrently against
        // it. Parallel files would race on the same rows.
        fileParallelism: false,
        testTimeout: 20_000,
        hookTimeout: 30_000,
    },
});
