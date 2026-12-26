import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    // eslint-config-next의 기본 제외 목록
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // 이 저장소에서 더한 것: 테스트 보고서와 Python 가상환경 자리
    "coverage/**",
    "test-results/**",
    ".venv/**",
  ]),
]);

export default eslintConfig;
