// @vitest-environment node
import { mkdirSync } from "node:fs";
import path from "node:path";
import { getRewrittenUrl, unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import nextConfig from "@/next.config";
import {
  DIVIDED_SESSIONS,
  EXAM_ID,
  makeInventedRound,
  makeOneRound,
  makeTempRoot,
  makeTwoRounds,
  removeDir,
  setExamsDir,
} from "./helpers";

// `next.config.ts`의 rewrite(M-1c-2): 잠긴 회차의 주소만 `/pass/…`로 가고, 무료 회차의 주소는 건드리지 않는다.
// Next.js가 주는 도구로 주소를 풀어 본다. 실제 서버가 어느 쪽을 그리는지는 보지 않는다.

let root = "";
let one = "";
let several = "";

beforeAll(() => {
  root = makeTempRoot("rewrites");
  one = makeOneRound(path.join(root, "one"));
  several = makeInventedRound(makeTwoRounds(path.join(root, "several")), 2018, DIVIDED_SESSIONS);
});

afterAll(() => {
  removeDir(root);
});

afterEach(() => {
  setExamsDir(null);
});

/** 주소가 넘어가는 곳. 그대로면 null. */
async function target(address: string): Promise<string | null> {
  const url = getRewrittenUrl(await unstable_getResponseFromNextConfig({ url: `https://example.test${address}`, nextConfig }));
  return url === null ? null : new URL(url).pathname;
}

async function beforeFiles() {
  const rewrites = await nextConfig.rewrites?.();
  if (rewrites === undefined || Array.isArray(rewrites)) throw new Error("beforeFiles가 없다");
  expect([rewrites.afterFiles, rewrites.fallback]).toEqual([[], []]);
  return rewrites.beforeFiles ?? [];
}

const FREE = ["", "/1-1", "/1-1/12", "/1-1/cbt", "/2-1/cbt", "/2-2/cbt", "/1-1/answers.json", "/2-2/answers.json"];

describe("잠긴 회차가 있을 때", () => {
  test.each(["2025", "2018"])("%s년의 교시·푸는 화면·문항·정답은 `/pass` 아래로 간다", async (year) => {
    setExamsDir(several);
    for (const rest of ["1-1", "1-1/cbt", "1-1/12", "1-1/answers.json", "9-9", "9-9/cbt"]) {
      expect(await target(`/${EXAM_ID}/${year}/${rest}`)).toBe(`/pass/${EXAM_ID}/${year}/${rest}`);
    }
    expect(await target(`/${EXAM_ID}/${year}`)).toBeNull();
  });

  test("무료 회차와 홈, 종목 홈, 기록 쪽은 그대로다", async () => {
    setExamsDir(several);
    for (const rest of FREE) expect(await target(`/${EXAM_ID}/2026${rest}`)).toBeNull();
    for (const address of ["/", `/${EXAM_ID}`, `/${EXAM_ID}/record`, "/sitemap.xml"]) expect(await target(address)).toBeNull();
  });
});

test("잠긴 회차가 없으면(공개 묶음) `/pass`로 가는 줄이 없다", async () => {
  setExamsDir(one);
  expect((await beforeFiles()).filter(({ destination }) => destination.startsWith("/pass"))).toEqual([]);
  for (const rest of FREE) expect(await target(`/${EXAM_ID}/2026${rest}`)).toBeNull();
  expect(await target(`/${EXAM_ID}/2025/1-1`)).toBeNull();
});

test("끝 마디의 이름이 정해진 쪽의 없는 주소는 어느 쪽에도 걸리지 않는 곳으로 간다(307이 되풀이되지 않게)", async () => {
  for (const dir of [one, several]) {
    setExamsDir(dir);
    for (const address of [
      `/${EXAM_ID}/2026/1-2/cbt`,
      `/${EXAM_ID}/2026/1-11/cbt`,
      `/${EXAM_ID}/2026/1-2/answers.json`,
      `/${EXAM_ID}/1999/1-1/cbt`,
      `/x${EXAM_ID}/2026/1-1/cbt`,
      "/nope/2026/1-1/cbt",
      "/nope/record",
      `/${EXAM_ID}x/record`,
    ]) {
      const to = await target(address);
      // 쪽 파일의 주소는 마디가 다섯을 넘지 않는다.
      expect(to?.split("/").length ?? 0, address).toBeGreaterThan(6);
    }
  }
});

test("종목이 하나도 없어도 만들어진다", async () => {
  const empty = path.join(root, "empty");
  mkdirSync(empty);
  setExamsDir(empty);
  expect((await beforeFiles()).filter(({ destination }) => destination.startsWith("/pass"))).toEqual([]);
  expect(await target("/nope/record")).not.toBeNull();
});
