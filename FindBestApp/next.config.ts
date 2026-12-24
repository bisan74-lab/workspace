import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `next dev`가 저장소 루트에 AGENTS.md를 만들거나 고치지 않게 한다.
  agentRules: false,
  experimental: {
    // 업그레이드 알림을 끈다. 켜 두면 `next dev`가 AGENTS.md에 블록을 쓰고,
    // 빌드할 때 npm 레지스트리를 조회하며, 에이전트가 돌린 빌드를 멈출 수 있다.
    // 보안 권고는 `npm audit`으로 확인한다.
    agentUpgrade: false,
  },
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
