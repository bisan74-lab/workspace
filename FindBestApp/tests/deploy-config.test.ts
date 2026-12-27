// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { ESLint } from "eslint";
import { expect, test } from "vitest";
import vitestConfig from "../vitest.config.mts";
import { ROOT } from "./content/helpers";

// 배포 설정(W-18). Vercel에서 실제로 먹는지는 여기서 알 수 없다(docs/backlog.md W-9의 차례 6·7).

const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

test("vercel.json은 함수의 지역(서울)만 정한다", () => {
  expect(JSON.parse(read("vercel.json"))).toEqual({ regions: ["icn1"] });
});

test("Node의 판은 22 계열 하나이고 package.json, package-lock.json, README가 같다", () => {
  expect(JSON.parse(read("package.json")).engines).toEqual({ node: "^22.22.2" });
  expect(JSON.parse(read("package-lock.json")).packages[""].engines).toEqual({ node: "^22.22.2" });
  expect(read("README.md")).toContain("Node.js 22.22.2 이상의 22 계열이 필요하다.");
});

test("Vercel의 빌드 결과(.vercel/)는 커밋되지 않고 ESLint와 Vitest가 보지 않는다", async () => {
  expect(read(".gitignore").split("\n")).toContain(".vercel/");
  expect(vitestConfig.test?.exclude).toContain(".vercel/**");
  const eslint = new ESLint({ cwd: ROOT });
  expect(await eslint.isPathIgnored(".vercel/output/functions/index.js")).toBe(true);
  expect(await eslint.isPathIgnored("app/page.tsx")).toBe(false);
});
