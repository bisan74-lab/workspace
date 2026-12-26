import type { NextConfig } from "next";
import { listExams } from "./lib/exams/catalog.ts";
import { examRewrites } from "./lib/exams/rewrites.ts";
import { buildEnv } from "./lib/site.ts";

const nextConfig: NextConfig = {
  // `next dev`가 저장소 루트에 AGENTS.md를 만들거나 고치지 않게 한다.
  agentRules: false,
  // 사이트의 주소와 신고를 받는 주소는 빌드에 준 값으로 굳힌다. 요청 때 그리는 쪽도 띄울 때의 값을 보지 않는다.
  env: buildEnv(),
  experimental: {
    // 업그레이드 알림을 끈다. 켜 두면 `next dev`가 AGENTS.md에 블록을 쓰고,
    // 빌드할 때 npm 레지스트리를 조회하며, 에이전트가 돌린 빌드를 멈출 수 있다.
    // 보안 권고는 `npm audit`으로 확인한다.
    agentUpgrade: false,
  },
  // 잠긴 회차의 주소를 요청 때 그리는 `app/pass/`로 넘긴다. 미리 만든 쪽보다 먼저 봐야 하므로 `beforeFiles`다.
  rewrites: async () => ({ beforeFiles: examRewrites(listExams()), afterFiles: [], fallback: [] }),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
