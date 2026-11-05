import { defineConfig } from "tsup";
export default defineConfig({
  entry: ["src/index.ts", "src/schema.ts"],
  format: ["esm", "cjs"],
  dts: true,
  clean: true,
  external: [
    "drizzle-orm",
    "drizzle-orm/pg-core",
    "drizzle-orm/node-postgres",
    "pg",
    "@apiora/oas-diagnostics",
    "@apiora/lint-storage",
  ],
});
