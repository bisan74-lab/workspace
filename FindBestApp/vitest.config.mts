import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // tsconfig.json의 paths(`@/*`)를 그대로 쓴다. 별칭을 두 곳에 적지 않는다.
    tsconfigPaths: true,
  },
  test: {
    environment: "jsdom",
    // 제한 시간은 여기 한 곳에서 정한다(테스트 파일에 따로 적으면 명령줄의 --testTimeout이 듣지 않는다).
    testTimeout: 120_000,
    hookTimeout: 120_000,
    setupFiles: ["./vitest.setup.ts"],
    // `e2e/`는 Playwright의 것이다(`npm run e2e`).
    exclude: [...configDefaults.exclude, ".next/**", ".vercel/**", "out/**", ".venv/**", "e2e/**"],
  },
});
