import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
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
import {
  addChoiceFigures,
  addFigure,
  EXAM_ID,
  makeInventedRound,
  makeTempRoot,
  pageProps,
  removeDir,
  SECOND_EXAM_ID,
  setExamsDir,
} from "./exams/helpers";
import { fakePng, FIGURE_ALT, figuredChoices } from "./fake-figure";

// 화면의 그림(C-2l 수용 기준 4·5)과 보기의 그림(S-7a-3 수용 기준 8~10). 2025년이 무료, 2016년이 잠긴 회차이고 둘 다 지어낸 것이다.
// 1번에 지문의 그림, 2번 보기에 글과 그림(`가`), 3번 보기에 그림만(`나`) 있다.

const request = vi.hoisted(() => ({ pass: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (request.pass === undefined ? undefined : { name: "pass", value: request.pass }) }),
}));

const SECRET = "가짜 열쇠 ".repeat(4);
const LOCKED_ALT = "잠긴 회차의 지어낸 그림: 길이 9km.";
const LOCKED_MARK = " 잠긴 보기의 그림.";
const KINDS = [
  { kind: "가", number: 2 },
  { kind: "나", number: 3 },
] as const;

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
  addChoiceFigures(dir, 2025);
  addChoiceFigures(dir, 2016, LOCKED_MARK);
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
  const images = Array.from(page.querySelectorAll('[data-part="figure"] img'));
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

/** 보기 다섯이 번호 → 글 → 그림의 차례이고, 그림과 라디오의 이름이 파일과 자료에서 온 그대로다. */
function expectChoiceFigures(html: string, { kind, number }: (typeof KINDS)[number], year: number, mark = "") {
  const page = document.createElement("div");
  page.innerHTML = html;
  const article = page.querySelector(`#q-${number}`) as Element;
  const { choices, choiceFigures, pngs } = figuredChoices(kind, number, { mark, seed: year });
  const rows = Array.from(article.querySelectorAll("ol > li, fieldset label"));
  expect(rows).toHaveLength(5);
  rows.forEach((row, i) => {
    const image = row.querySelector("img") as HTMLImageElement;
    // 글을 모두 이으면 번호와 보기의 글뿐이고, 그림은 그 뒤에 있다.
    expect(row.textContent).toBe(`${"①②③④⑤"[i]}${choices[i]}`);
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    while (walker.nextNode() !== null) {
      expect(walker.currentNode.compareDocumentPosition(image)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
    expect(row.querySelectorAll("span:empty")).toHaveLength(0);
    expect(row.querySelectorAll("img")).toHaveLength(1);
    expect(image.getAttribute("src")).toBe(`data:image/png;base64,${pngs[i].toString("base64")}`);
    expect(image.getAttribute("alt")).toBe(choiceFigures[i].alt);
    expect([image.getAttribute("width"), image.getAttribute("height")]).toEqual(
      [pngs[i].readUInt32BE(16), pngs[i].readUInt32BE(20)].map(String),
    );
    const radio = row.querySelector("input");
    if (radio === null) return;
    const name = [`${"①②③④⑤"[i]}`, ...(kind === "가" ? [choices[i]] : []), choiceFigures[i].alt].join(" ");
    expect(radio.getAttribute("aria-label")).toBe(name);
  });
  // 보기 둘레에 파일 이름, 해시, 정답을 짐작할 속성이 없다.
  const around = rows.map((row) => row.outerHTML.replaceAll(/ src="[^"]*"/g, "")).join("");
  expect(around).not.toMatch(/ (title|data-[a-z-]+)=|\.png|정답/);
  expect(Array.from(around.matchAll(/ (aria-[a-z]+)=/g), ([, name]) => name).every((name) => name === "aria-label")).toBe(true);
  for (const { sha256 } of choiceFigures) expect(around).not.toContain(sha256);
}

test.each(KINDS)("무료 회차의 화면 셋에서 $kind 꼴의 보기 다섯이 번호, 글, 그림의 차례로 나온다", async (which) => {
  const props = pageProps(params("2025"));
  for (const page of [
    await FreeSessionPage(props),
    await FreeCbtPage(props),
    await FreeQuestionPage(pageProps({ ...params("2025"), number: String(which.number) })),
  ]) {
    expectChoiceFigures(renderToString(page), which, 2025);
  }
});

test("보기의 그림을 누르면 그 보기가 골라지고 저장된다", async () => {
  // jsdom에는 화면을 미는 메서드가 없다.
  Element.prototype.scrollIntoView = function () {};
  window.localStorage.clear();
  const { container, unmount } = render(await FreeCbtPage(pageProps(params("2025"))));
  fireEvent.click(screen.getByRole("button", { name: "시간 없이 풀기" }));
  for (const [number, choice] of [[2, 4], [3, 5]]) {
    const row = container.querySelectorAll(`#q-${number} label`)[choice - 1];
    fireEvent.click(row.querySelector("img") as Element);
    expect(row.querySelector("input")?.checked).toBe(true);
  }
  expect(JSON.parse(window.localStorage.getItem("cbt:gongin-2025-1-1") ?? "null").answers).toEqual({ 2: 4, 3: 5 });
  unmount();
  window.localStorage.clear();
});

const lockedPages = (number = 1) => {
  const props = pageProps(params("2016"));
  const question = pageProps({ ...params("2016"), number: String(number) });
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
    for (const which of KINDS) {
      for (const { page } of lockedPages(which.number)) {
        expectChoiceFigures(renderToString(await page()), which, 2016, LOCKED_MARK);
      }
    }
  });

  test.each([
    ["이용권이 없으면", () => undefined],
    ["기한이 지났으면", () => pass(-1)],
    ["다른 종목의 이용권이면", () => signPass({ examId: SECOND_EXAM_ID, expiresAt: Date.now() + 3_600_000 }, SECRET)],
  ])("%s 그림의 바이트도 글도 나오지 않는다", async (_what, passOf) => {
    request.pass = passOf();
    const bodies = [await answers()];
    const choices = KINDS.map(({ kind, number }) => figuredChoices(kind, number, { mark: LOCKED_MARK, seed: 2016 }));
    for (const { page, metadata } of [1, 2, 3].flatMap(lockedPages)) {
      const element = await page();
      bodies.push(renderToString(element), JSON.stringify(element), JSON.stringify(await metadata()));
    }
    for (const body of bodies) {
      expect(body).not.toMatch(/data:image|\.png|<img/);
      expect(body).not.toContain(LOCKED_ALT);
      expect(body).not.toContain(lockedPng.toString("base64").slice(60, 120));
      expect(body).not.toContain(LOCKED_MARK.trim());
      for (const png of choices.flatMap(({ pngs }) => pngs)) expect(body).not.toContain(png.toString("base64").slice(60, 120));
      for (const { sha256 } of choices.flatMap(({ choiceFigures }) => choiceFigures)) expect(body).not.toContain(sha256);
    }
    expect(findLockedSession(EXAM_ID, "2016", "1-1", [], Date.now())).toBeNull();
    expect(findFreeSession(EXAM_ID, "2016", "1-1")).toBeNull();
  });
});

test("그림이 없는 교시에는 `figures`가 없다", () => {
  expect(findFreeSession(EXAM_ID, "2025", "1-1")?.figures?.size).toBe(11);
  expect(findFreeSession(EXAM_ID, "2025", "2-1")).not.toHaveProperty("figures");
});

test("그림을 받지 못한 문항은 조용히 넘기지 않고 자리를 붙여 던진다", () => {
  const found = findFreeSession(EXAM_ID, "2025", "1-1");
  if (found === null) throw new Error("교시가 없다");
  const draw = (index: number, pick: boolean) => () =>
    renderToString(<QuestionView round={found.round} session={found.session} question={found.questions[index]} pick={pick} />);
  expect(draw(0, false)).toThrow(/2025년 .* 1번: 그림 1-1-1\.png/);
  for (const pick of [true, false]) {
    expect(draw(1, pick)).toThrow(/2025년 .* 2번: 그림 1-1-2-1\.png/);
    expect(draw(2, pick)).toThrow(/2025년 .* 3번: 그림 1-1-3-1\.png/);
  }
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

test("읽어 둔 뒤에 보기의 그림 하나가 바뀌면 다시 읽어 던진다", () => {
  const copy = path.join(root, "changed-choice");
  makeInventedRound(copy, 2016);
  addChoiceFigures(copy, 2016);
  setExamsDir(copy);
  expect(findFreeSession(EXAM_ID, "2016", "1-1")?.figures?.size).toBe(10);
  writeFileSync(path.join(copy, EXAM_ID, "2016", "1-1-3-4.png"), fakePng(100, 50));
  expect(() => findFreeSession(EXAM_ID, "2016", "1-1")).toThrow(ExamsFolderError);
  expect(() => findFreeSession(EXAM_ID, "2016", "1-1")).toThrow(/questions\[2\]\.choiceFigures\[3\]\.sha256: 3번: /);
});
