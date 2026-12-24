import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // tsconfig.json의 paths(`@/*`)를 그대로 쓴다. 별칭을 두 곳에 적지 않는다.
    tsconfigPaths: true,
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    exclude: [...configDefaults.exclude, ".next/**", "out/**", ".venv/**"],
  },
});
