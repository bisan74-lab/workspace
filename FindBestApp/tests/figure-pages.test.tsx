import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import FreeQuestionPage from "@/app/[exam]/[year]/[session]/[number]/page";
import FreeCbtPage from "@/app/[exam]/[year]/[session]/cbt/page";
import FreeSessionPage from "@/app/[exam]/[year]/[session]/page";
import { QuestionView } from "@/app/_components/question/question-view";
import * as answersRoute from "@/app/pass/[exam]/[year]/[session]/answers.json/route";
import CbtPage, * as cbtPage from "@/app/pass/[exam]/[year]/[session]/cbt/page";
import QuestionPage, * as questionPage from "@/app/pass/[exam]/[year]/[session]/[number]/page";
import SessionPage, * as sessionPage from "@/app/pass/[exam]/[year]/[session]/page";
import { signPass } from "@/lib/entitlement";
import { ExamsFolderError, findFreeSession, findLockedSession } from "@/lib/exams";
import { addFigure, EXAM_ID, makeInventedRound, makeTempRoot, pageProps, removeDir, setExamsDir } from "./exams/helpers";
import { fakePng, FIGURE_ALT } from "./fake-figure";

// 화면의 그림(C-2l 수용 기준 4·5). 2025년이 무료, 2016년이 잠긴 회차이고 둘 다 지어낸 것이다.

const request = vi.hoisted(() => ({ pass: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (request.pass === undefined ? undefined : { name: "pass", value: request.pass }) }),
}));

const SECRET = "가짜 열쇠 ".repeat(4);
const LOCKED_ALT = "잠긴 회차의 지어낸 그림: 길이 9km.";

let root = "";
let dir = "";
let freePng: Buffer;
let lockedPng: Buffer;

beforeAll(() => {
  root = makeTempRoot("figure-pages");
  dir = path.join(root, "exams");
  makeInventedRound(dir, 2025, [
    { stage: 1, period: 1, subjects: ["지어낸 과목 가", "지어낸 과목 나"] },
    { stage: 2, period: 1, subjects: ["지어낸 과목 다", "지어낸 과목 라"] },
    { stage: 2, period: 2, subjects: ["지어낸 과목 마"] },
  ]);
  makeInventedRound(dir, 2016);
  freePng = addFigure(dir, 2025);
  lockedPng = addFigure(dir, 2016, LOCKED_ALT);
});

afterAll(() => {
  removeDir(root);
});

beforeEach(() => {
  setExamsDir(dir);
  vi.stubEnv("PASS_SECRET", SECRET);
  request.pass = undefined;
});

afterEach(() => {
  vi.unstubAllEnvs();
  setExamsDir(null);
});

const params = (year: string) => ({ exam: EXAM_ID, year, session: "1-1" });

/** 그림이 지문과 보기 사이에 한 번 있고, 바이트와 크기와 글이 파일과 같다. */
function expectFigure(html: string, png: Buffer, alt: string) {
  const page = document.createElement("div");
  page.innerHTML = html;
  const images = Array.from(page.querySelectorAll("img"));
  expect(images).toHaveLength(1);
  const [image] = images;
  expect(image.getAttribute("src")).toBe(`data:image/png;base64,${png.toString("base64")}`);
  expect(image.getAttribute("alt")).toBe(alt);
  expect([image.getAttribute("width"), image.getAttribute("height")]).toEqual(["840", "360"]);
  const article = image.closest("article");
  expect(article?.id).toBe("q-1");
  const parts = Array.from(article?.children ?? []);
  const at = parts.findIndex((part) => part.contains(image));
  expect(parts[at - 1].getAttribute("data-part")).toBe("stem");
  expect(parts[at + 1].matches("ol, fieldset")).toBe(true);
}

test("무료 회차의 화면 셋에서 그림이 지문과 보기 사이에 나온다", async () => {
  const props = pageProps(params("2025"));
  for (const page of [
    await FreeSessionPage(props),
    await FreeCbtPage(props),
    await FreeQuestionPage(pageProps({ ...params("2025"), number: "1" })),
  ]) {
    expectFigure(renderToString(page), freePng, FIGURE_ALT);
  }
});

const lockedPages = () => {
  const props = pageProps(params("2016"));
  const question = pageProps({ ...params("2016"), number: "1" });
  return [
    { page: () => SessionPage(props), metadata: () => sessionPage.generateMetadata(props) },
    { page: () => CbtPage(props), metadata: () => cbtPage.generateMetadata(props) },
    { page: () => QuestionPage(question), metadata: () => questionPage.generateMetadata(question) },
  ];
};
const answers = async () =>
  (await answersRoute.GET(new Request("http://localhost/"), { params: Promise.resolve(params("2016")) })).text();
const pass = (minutes: number) => signPass({ examId: EXAM_ID, expiresAt: Date.now() + minutes * 60_000 }, SECRET);

describe("잠긴 회차", () => {
  test("이용권이 있으면 화면 셋에 그림이 나온다. 정답 파일에는 없다", async () => {
    request.pass = pass(60);
    for (const { page } of lockedPages()) expectFigure(renderToString(await page()), lockedPng, LOCKED_ALT);
    expect(await answers()).not.toMatch(/png|그림/);
  });

  test.each([
    ["이용권이 없으면", undefined],
    ["기한이 지났으면", -1],
  ])("%s 그림의 바이트도 글도 나오지 않는다", async (_what, minutes) => {
    request.pass = minutes === undefined ? undefined : pass(minutes);
    const bodies = [await answers()];
    for (const { page, metadata } of lockedPages()) {
      const element = await page();
      bodies.push(renderToString(element), JSON.stringify(element), JSON.stringify(await metadata()));
    }
    for (const body of bodies) {
      expect(body).not.toMatch(/data:image|\.png|<img/);
      expect(body).not.toContain(LOCKED_ALT);
      expect(body).not.toContain(lockedPng.toString("base64").slice(60, 120));
    }
    expect(findLockedSession(EXAM_ID, "2016", "1-1", [], Date.now())).toBeNull();
    expect(findFreeSession(EXAM_ID, "2016", "1-1")).toBeNull();
  });
});

test("그림이 없는 교시에는 `figures`가 없다", () => {
  expect(findFreeSession(EXAM_ID, "2025", "1-1")?.figures?.size).toBe(1);
  expect(findFreeSession(EXAM_ID, "2025", "2-1")).not.toHaveProperty("figures");
});

test("그림을 받지 못한 문항은 조용히 넘기지 않고 자리를 붙여 던진다", () => {
  const found = findFreeSession(EXAM_ID, "2025", "1-1");
  if (found === null) throw new Error("교시가 없다");
  expect(() => renderToString(<QuestionView round={found.round} session={found.session} question={found.questions[0]} />)).toThrow(
    /2025년 .* 1번: 그림 1-1-1\.png/,
  );
});

test("읽어 둔 뒤에 그림 파일이 바뀌거나 사라지면 다시 읽어 던진다", () => {
  const copy = path.join(root, "changed");
  makeInventedRound(copy, 2016);
  addFigure(copy, 2016);
  setExamsDir(copy);
  const file = path.join(copy, EXAM_ID, "2016", "1-1-1.png");
  expect(findFreeSession(EXAM_ID, "2016", "1-1")?.figures?.size).toBe(1);
  writeFileSync(file, fakePng(100, 50));
  expect(() => findFreeSession(EXAM_ID, "2016", "1-1")).toThrow(ExamsFolderError);
  rmSync(file);
  expect(() => findFreeSession(EXAM_ID, "2016", "1-1")).toThrow(/그림 파일이 없습니다/);
});
