import path from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import QuestionPage, * as questionPage from "@/app/[exam]/[year]/[session]/[number]/page";
import CbtPage from "@/app/[exam]/[year]/[session]/cbt/page";
import SessionPage, * as sessionPage from "@/app/[exam]/[year]/[session]/page";
import RoundPage from "@/app/[exam]/[year]/page";
import LockedQuestionPage from "@/app/pass/[exam]/[year]/[session]/[number]/page";
import LockedCbtPage from "@/app/pass/[exam]/[year]/[session]/cbt/page";
import LockedSessionPage from "@/app/pass/[exam]/[year]/[session]/page";
import sitemap from "@/app/sitemap";
import { signPass } from "@/lib/entitlement";
import { findFreeQuestion, findFreeSession, loadCatalog } from "@/lib/exams";
import { editJson, EXAM_ID, makeTempRoot, makeTwoExams, pageProps, removeDir, SECOND_EXAM_ID, setExamsDir } from "./exams/helpers";

// 과목에 딸린 안내 글(S-7a-2). 회차와 안내는 모두 지어낸 것이다. 둘째 종목의 2026년(무료)과 두 종목의 2025년(잠긴 회차)의
// 첫 과목(1~40번)에 서로 다른 안내가 있다. 잠긴 쪽을 이용권으로 여는 것은 열린 회차 목록에 있는 첫 종목으로 본다.

const FREE = "※ 창고 갑의 <u>모든 값</u>은 원 단위이고 크기는 12m<sup>2</sup>이다. 무료안내표식";
const LOCKED = "※ 창고 을의 모든 값은 지어낸 것이다. 잠긴안내표식";
const TITLE = "지어낸 과목 가 1~40번 공통 안내";
const KEY = "cbt:jutaek-2026-1-1";
const SECRET = "가짜 열쇠 ".repeat(4);

const request = vi.hoisted(() => ({ pass: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "pass" && request.pass !== undefined ? { name, value: request.pass } : undefined),
  }),
}));

let root = "";
let both = "";
let plain = "";

beforeAll(() => {
  root = makeTempRoot("subject-notice");
  plain = makeTwoExams(path.join(root, "plain"));
  both = makeTwoExams(path.join(root, "both"));
  for (const [file, notice] of [
    [`${SECOND_EXAM_ID}/2026`, FREE],
    [`${SECOND_EXAM_ID}/2025`, LOCKED],
    [`${EXAM_ID}/2025`, LOCKED],
  ]) {
    editJson(both, `${file}/1-1.json`, (draft) => (draft.subjects[0].notice = notice));
  }
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  Element.prototype.scrollIntoView = function () {};
});

afterAll(() => {
  removeDir(root);
});

beforeEach(() => {
  setExamsDir(both);
  window.localStorage.clear();
  request.pass = undefined;
  vi.stubEnv("PASS_SECRET", SECRET);
  vi.stubEnv("SITE_URL", "https://example.test");
  vi.stubGlobal("fetch", async () => Response.json({ answers: Array.from({ length: 80 }, (_, i) => [(i % 5) + 1]) }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  setExamsDir(null);
});

type Where = { exam?: string; year?: string; session?: string };
const place = ({ exam = SECOND_EXAM_ID, year = "2026", session = "1-1" }: Where = {}) => ({ exam, year, session });
const sessionBody = (where?: Where) => SessionPage(pageProps(place(where)));
const cbtBody = (where?: Where) => CbtPage(pageProps(place(where)));
const questionBody = (number: string, where?: Where) => QuestionPage(pageProps({ ...place(where), number }));

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html").body;
const notices = (container: ParentNode) => Array.from(container.querySelectorAll<HTMLDetailsElement>('[data-part="notice"]'));
const follows = (before: Element | null | undefined, after: Element | null | undefined) =>
  before != null && after != null && Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("교시 쪽", () => {
  test("첫 과목의 제목과 1번 사이에 펼친 채 한 번 있고, 글의 밑줄과 위첨자를 그린다", async () => {
    const body = parse(renderToString(await sessionBody()));
    const [notice, ...rest] = notices(body);
    expect(rest).toEqual([]);
    expect(notice.open).toBe(true);
    expect(notice.querySelector("summary")?.textContent).toBe(TITLE);
    expect(notice.querySelector("p")?.textContent).toBe("※ 창고 갑의 모든 값은 원 단위이고 크기는 12m2이다. 무료안내표식");
    expect(notice.querySelector("u")?.textContent).toBe("모든 값");
    expect(notice.querySelector("sup")?.textContent).toBe("2");
    expect(follows(body.querySelector("#subject-1"), notice)).toBe(true);
    expect(follows(notice, body.querySelector("#q-1"))).toBe(true);
    expect(body.textContent?.split("무료안내표식")).toHaveLength(2);
  });

  test("안내가 없는 교시에는 없다", async () => {
    expect(notices(parse(renderToString(await sessionBody({ session: "1-2" }))))).toEqual([]);
  });
});

describe("문항 쪽", () => {
  test.each(["1", "15", "40"])("%s번: 과목 이름과 지문 사이에 펼친 채 있다", async (number) => {
    const body = parse(renderToString(await questionBody(number)));
    const [notice, ...rest] = notices(body);
    expect(rest).toEqual([]);
    expect(notice.open).toBe(true);
    expect(notice.previousElementSibling?.textContent).toBe("지어낸 과목 가");
    expect(follows(notice, body.querySelector('[data-part="stem"]'))).toBe(true);
  });

  test("다른 과목과 다른 교시의 문항에는 없다", async () => {
    for (const body of [await questionBody("41"), await questionBody("80"), await questionBody("1", { session: "1-2" })]) {
      expect(renderToString(body)).not.toMatch(/공통 안내|안내표식/);
    }
  });

  test("쪽의 제목과 설명에는 안내가 들어가지 않는다", async () => {
    const data = [
      await questionPage.generateMetadata(pageProps({ ...place(), number: "1" })),
      await sessionPage.generateMetadata(pageProps(place())),
    ];
    expect(JSON.stringify(data)).not.toContain("안내");
  });
});

/** 보이는 문항 칸 하나. */
function shownItem(container: Element): Element {
  const shown = container.querySelectorAll("form [data-item]:not([hidden])");
  expect(shown).toHaveLength(1);
  return shown[0];
}
const shownNumber = (container: Element) => shownItem(container).querySelector("article h2")?.textContent;
const save = (value: object) => window.localStorage.setItem(KEY, JSON.stringify({ v: 2, ...value }));
const openCbt = async () => {
  const page = await cbtBody();
  return act(async () => render(page).container);
};
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

describe("푸는 화면", () => {
  test("첫 과목의 문항마다 과목 이름과 지문 사이에 있고 첫 문항만 펼쳐 있다. 둘째 과목에는 없다", async () => {
    const items = Array.from(parse(renderToString(await cbtBody())).querySelectorAll("[data-item]"));
    expect(items).toHaveLength(80);
    items.forEach((item, i) => {
      const found = notices(item);
      expect(found.map(({ open }) => open)).toEqual(i >= 40 ? [] : [i === 0]);
      if (i >= 40) return;
      expect(found[0].querySelector("summary")?.textContent).toBe(TITLE);
      expect(found[0].previousElementSibling?.textContent).toBe("지어낸 과목 가");
      expect(follows(found[0], item.querySelector('[data-part="stem"]'))).toBe(true);
    });
  });

  test("41번부터 풀다가 답안 표로 15번에 가도 접힌 줄이 있다", async () => {
    save({ answers: { 41: 1 }, current: 41, run: { state: "untimed" } });
    const container = await openCbt();
    expect(shownNumber(container)).toBe("41번");
    expect(notices(shownItem(container))).toEqual([]);
    await press(/답안 표/);
    await press(/^15번/);
    expect(shownNumber(container)).toBe("15번");
    expect(notices(shownItem(container)).map(({ open }) => open)).toEqual([false]);
  });

  test("줄을 눌러도 고른 답, 저장된 글, 보던 문항이 그대로이고 제출되지 않는다", async () => {
    save({ answers: { 15: 2 }, current: 15, run: { state: "untimed" } });
    const container = await openCbt();
    const submitted = vi.fn();
    container.querySelector("form")?.addEventListener("submit", submitted);
    const before = window.localStorage.getItem(KEY);
    const summary = notices(shownItem(container))[0].querySelector("summary") as HTMLElement;
    for (const open of [true, false]) {
      await act(async () => summary.click());
      expect(notices(shownItem(container))[0].open).toBe(open);
      expect(window.localStorage.getItem(KEY)).toBe(before);
      expect(shownNumber(container)).toBe("15번");
      expect(Array.from(container.querySelectorAll("input:checked"), (radio) => radio.getAttribute("name"))).toEqual(["q-15"]);
    }
    expect(submitted).not.toHaveBeenCalled();
  });

  test("채점한 뒤 다시 보는 문항에도 있고, 결과 화면에는 보이지 않는다", async () => {
    const run = { state: "submitted", at: Date.UTC(2026, 0, 2, 3), elapsed: 1000, late: false };
    save({ answers: { 15: 1, 41: 1 }, current: 1, run });
    const container = await openCbt();
    expect(container.querySelector("form")?.hidden).toBe(true);
    expect(notices(container).filter((notice) => notice.closest("form") === null)).toEqual([]);
    await press(/^15번/);
    expect(shownNumber(container)).toBe("15번");
    expect(container.querySelector("[data-grade]")).not.toBeNull();
    expect(notices(shownItem(container)).map(({ open }) => open)).toEqual([false]);
  });
});

describe("안내가 없으면 화면이 그대로다", () => {
  test("같은 회차에서 안내만 뺀 폴더와, 안내가 걸리지 않는 쪽의 HTML이 같다", async () => {
    const seen = async () => [
      renderToString(await questionBody("41")),
      renderToString(await sessionBody({ session: "1-2" })),
      renderToString(await cbtBody({ session: "1-2" })),
      renderToString(await sessionBody({ exam: EXAM_ID })),
      renderToString(await RoundPage(pageProps({ exam: SECOND_EXAM_ID, year: "2026" }))),
    ];
    const withNotice = await seen();
    setExamsDir(plain);
    expect(await seen()).toEqual(withNotice);
  });

  test("안내가 없는 교시와 문항의 값에는 키가 없다", () => {
    expect(findFreeSession(SECOND_EXAM_ID, "2026", "1-1")?.notices).toEqual([{ name: "지어낸 과목 가", from: 1, to: 40, notice: FREE }]);
    expect(findFreeSession(SECOND_EXAM_ID, "2026", "1-2")).not.toHaveProperty("notices");
    expect(findFreeQuestion(SECOND_EXAM_ID, "2026", "1-1", "40")).toHaveProperty("notice.notice", FREE);
    expect(findFreeQuestion(SECOND_EXAM_ID, "2026", "1-1", "41")).not.toHaveProperty("notice");
  });
});

describe("잠긴 회차의 안내는 연 사람에게만 나간다", () => {
  const lockedBodies = (exam: string) => [
    () => LockedSessionPage(pageProps(place({ exam, year: "2025" }))),
    () => LockedCbtPage(pageProps(place({ exam, year: "2025" }))),
    () => LockedQuestionPage(pageProps({ ...place({ exam, year: "2025" }), number: "15" })),
  ];

  test("회차 목록의 과목에는 이름과 번호만 있고, 목록·회차 쪽·sitemap 어디에도 안내가 없다", async () => {
    const catalog = loadCatalog();
    for (const { subjects } of catalog.exams.flatMap(({ rounds }) => rounds.flatMap(({ sessions }) => sessions))) {
      for (const subject of subjects) expect(Object.keys(subject)).toEqual(["name", "from", "to"]);
    }
    const seen = [JSON.stringify(catalog), JSON.stringify(sitemap())];
    for (const exam of [EXAM_ID, SECOND_EXAM_ID]) {
      for (const year of ["2025", "2026"]) {
        seen.push(renderToString(await RoundPage(pageProps({ exam, year }))));
      }
    }
    for (const text of seen) expect(text).not.toContain("안내표식");
  });

  test.each([EXAM_ID, SECOND_EXAM_ID])("이용권 없이 %s의 2025년을 열면 어느 화면에도 없다", async (exam) => {
    for (const open of lockedBodies(exam)) {
      const page = await open();
      expect(renderToString(page)).not.toMatch(/안내표식|공통 안내/);
      expect(JSON.stringify(page)).not.toContain("안내표식");
    }
  });

  test("이용권이 있으면 세 화면에 그 회차의 안내가 나온다", async () => {
    request.pass = signPass({ examId: EXAM_ID, expiresAt: Date.now() + 60_000 }, SECRET);
    const counts: number[] = [];
    for (const open of lockedBodies(EXAM_ID)) {
      const html = renderToString(await open());
      expect(html).not.toContain("무료안내표식");
      counts.push(html.split("잠긴안내표식").length - 1);
    }
    expect(counts).toEqual([1, 40, 1]);
  });
});
