// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";
import * as route from "@/app/[exam]/[year]/[session]/answers.json/route";
import { EXAM_ID, makeLockedRound, makeTempRoot, removeDir, setExamsDir } from "./exams/helpers";

// 정답 파일 `/<종목>/<연도>/<차수>-<교시>/answers.json`(W-3a 수용 기준 1·2). 잠긴 회차가 있는 지어낸 폴더로 본다.

let root = "";

beforeAll(() => {
  root = makeLockedRound(path.join(makeTempRoot("answers-route"), "exams"));
  setExamsDir(root);
});

afterAll(() => {
  setExamsDir(null);
  removeDir(path.dirname(root));
});

afterEach(() => {
  setExamsDir(root);
});

const get = (year: string, session: string) =>
  route.GET(new Request("http://localhost/"), { params: Promise.resolve({ exam: EXAM_ID, year, session }) });

test("빌드할 때 굳히고, 미리 만드는 것은 무료 회차의 교시뿐이다", () => {
  expect([route.dynamic, route.dynamicParams]).toEqual(["force-static", false]);
  expect(route.generateStaticParams()).toEqual(
    ["1-1", "2-1", "2-2"].map((session) => ({ exam: EXAM_ID, year: "2026", session })),
  );
});

test("그 교시의 정답을 JSON으로 주고 검색에 나오지 않게 한다", async () => {
  const file = JSON.parse(readFileSync(path.join(root, EXAM_ID, "2026", "answers.json"), "utf8"));
  for (const { stage, period, answers } of file.sessions) {
    const response = await get("2026", `${stage}-${period}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^application\/json/);
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    expect(await response.json()).toEqual({ answers });
  }
});

test.each([
  ["2025", "1-1"],
  ["2025", "2-1"],
  ["2025", "2-2"],
  ["2026", "1-2"],
])("잠긴 회차와 없는 교시 %s/%s는 404다", async (year, session) => {
  await expect(get(year, session)).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
});
