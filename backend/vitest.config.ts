import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    maxWorkers: 2,
    include: ["test/**/*.test.ts"],
    // Some integration tests seed large SQLite histories and start child processes.
    testTimeout: 30000,
    hookTimeout: 15000,
  },
});
