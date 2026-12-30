import path from "node:path";
import { act, cleanup, render, within } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import ExamPage from "@/app/[exam]/page";
import HomePage from "@/app/page";
import { SITE_DESCRIPTION } from "@/lib/site";
import { DIVIDED_SESSIONS, EXAM_ID, makeInventedRound, makeTempRoot, pageProps, removeDir, setExamsDir } from "./exams/helpers";

// 홈의 "이어 풀기"(W-17). 회차는 모두 지어낸 것이다: 2020년이 무료, 2016년이 이용권으로 여는 회차(2차가 한 교시),
// 2018년이 아직 열지 않은 회차다. 저장 값의 꼴과 검사는 `cbt/progress.test.ts`가 본다.

const MINUTE = 60_000;
const FIRST = "cbt:gongin-2020-1-1";
const [RUNNING, OVER_TIME, PAUSED, OVER, UNTIMED, SUBMITTED] = [
  () => ({ state: "running", endsAt: Date.now() + 60 * MINUTE }),
  () => ({ state: "running", endsAt: Date.now() - 1 }),
  // 2차 2교시의 시험 시간 그대로다. 그 교시의 시간을 짧게 넘기면 어긋난 값으로 읽혀 줄이 없어진다.
  () => ({ state: "paused", left: 50 * MINUTE }),
  () => ({ state: "over" }),
  () => ({ state: "untimed" }),
  () => ({ state: "submitted", at: 1, elapsed: null, late: false }),
];
/** 풀던 것에 관한 글. 풀던 것이 없는 화면과 서버의 HTML에는 하나도 없다. */
const ONGOING_WORDS = /이어 풀기|답한 문항|멈춤|시간이 가고 있습니다|시험 시간 끝남|시간 없이 푸는 중/;

let root = "";
let dir = "";

beforeAll(() => {
  root = makeTempRoot("ongoing");
  dir = path.join(root, "exams");
  makeInventedRound(dir, 2020, DIVIDED_SESSIONS);
  makeInventedRound(dir, 2018, DIVIDED_SESSIONS);
  makeInventedRound(dir, 2016);
});

afterAll(() => {
  removeDir(root);
});

beforeEach(() => {
  setExamsDir(dir);
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  setExamsDir(null);
});

const valueOf = (run: unknown, answers: Record<number, number> = { 1: 3, 2: 4 }) => ({ v: 2, answers, current: 2, run });
const save = (key: string, value: unknown) =>
  window.localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));

const section = (container: HTMLElement) => within(container).queryByRole("region", { name: "이어 풀기" });
const listed = (container: HTMLElement) =>
  Array.from(section(container)?.querySelectorAll("a") ?? [], (link) => [
    link.getAttribute("href"),
    ...Array.from(link.querySelectorAll("span"), (line) => line.textContent),
  ]);

describe("홈", () => {
  const open = () => render(<HomePage />).container;

  test.each([
    ["시간을 재는 중", RUNNING, "시간이 가고 있습니다"],
    ["시간이 지남", OVER_TIME, "시험 시간 끝남"],
    ["시간이 끝난 뒤 계속", OVER, "시험 시간 끝남"],
    ["멈춤", PAUSED, "멈춤"],
    ["시간 없이", UNTIMED, "시간 없이 푸는 중"],
  ])("%s: 회차와 종목과 교시, 답한 문항 수, 상태가 있는 링크 하나가 그 교시의 푸는 화면으로 간다", (_state, run, text) => {
    save(FIRST, valueOf(run()));
    expect(listed(open())).toEqual([["/gongin/2020/1-1/cbt", "2020년 제31회 공인중개사 1차 1교시", `답한 문항 2개, ${text}`]]);
  });

  test("답을 하나도 고르지 않았어도 시작했으면 나온다", () => {
    save(FIRST, valueOf(PAUSED(), {}));
    expect(listed(open())).toEqual([["/gongin/2020/1-1/cbt", "2020년 제31회 공인중개사 1차 1교시", "답한 문항 0개, 멈춤"]]);
  });

  test("여럿이면 회차 목록의 차례다. 이용권으로 여는 회차도 나오고, 교시 이름을 쓰지 않는 해에는 교시라는 말이 없다", () => {
    save("cbt:gongin-2016-2-1", valueOf(UNTIMED(), { 120: 1 }));
    save("cbt:gongin-2020-2-2", valueOf(PAUSED()));
    save(FIRST, valueOf(RUNNING()));
    expect(listed(open()).map(([href, title]) => [href, title])).toEqual([
      ["/gongin/2020/1-1/cbt", "2020년 제31회 공인중개사 1차 1교시"],
      ["/gongin/2020/2-2/cbt", "2020년 제31회 공인중개사 2차 2교시"],
      ["/gongin/2016/2-1/cbt", "2016년 제27회 공인중개사 2차"],
    ]);
  });

  test("자리: 종목 목록의 뒤이고 맨 끝이다. 늦게 나와도 종목 목록을 밀지 않는다", () => {
    save(FIRST, valueOf(RUNNING()));
    const own = section(open());
    expect(own?.previousElementSibling?.getAttribute("aria-labelledby")).toBe("exams-heading");
    expect(own?.nextElementSibling).toBeNull();
  });

  test.each<[string, () => void]>([
    ["기록이 없음", () => {}],
    ["시작하지 않고 답만 고름", () => save(FIRST, valueOf(null))],
    ["시계가 없던 판", () => save(FIRST, { v: 1, answers: { 1: 1 }, current: 1 })],
    ["제출한 풀이", () => save(FIRST, valueOf(SUBMITTED()))],
    ["깨진 저장", () => save(FIRST, JSON.stringify(valueOf(RUNNING())).slice(0, -2))],
    ["어긋난 답", () => save(FIRST, valueOf(RUNNING(), { 81: 1 }))],
    ["모르는 판", () => save(FIRST, { ...valueOf(RUNNING()), v: 9 })],
    ["아직 열지 않은 회차", () => save("cbt:gongin-2018-1-1", valueOf(RUNNING()))],
    ["목록에 없는 회차와 종목", () => {
      save("cbt:gongin-2013-1-1", valueOf(RUNNING()));
      save("cbt:other-2020-1-1", valueOf(RUNNING()));
    }],
    ["저장소가 막힘", () => {
      save(FIRST, valueOf(RUNNING()));
      vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
        throw new DOMException("막음", "SecurityError");
      });
    }],
  ])("%s: 풀던 것에 관한 글이 없고 서버에서 그린 것 그대로다. 콘솔 오류가 없다", (_case, prepare) => {
    const error = vi.spyOn(console, "error");
    const html = renderToString(<HomePage />);
    prepare();
    const container = open();
    expect(container.textContent).not.toMatch(ONGOING_WORDS);
    expect(container.querySelector("main")?.outerHTML).toBe(new DOMParser().parseFromString(html, "text/html").querySelector("main")?.outerHTML);
    expect(error).not.toHaveBeenCalled();
  });

  test("서버의 HTML에는 풀던 것이 있어도 그 글이 없고, 어긋남 없이 붙은 뒤에 나온다", async () => {
    save(FIRST, valueOf(RUNNING()));
    const html = renderToString(<HomePage />);
    expect(html).not.toMatch(ONGOING_WORDS);
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = html;
    const errors: unknown[] = [];
    const app = await act(async () => hydrateRoot(container, <HomePage />, { onRecoverableError: (error) => errors.push(error) }));
    expect(errors).toEqual([]);
    expect(listed(container)).toHaveLength(1);
    act(() => app.unmount());
    container.remove();
  });

  test("저장을 바꾸지 않는다", () => {
    save(FIRST, valueOf(OVER_TIME()));
    save("cbt:gongin-2020-2-1", "{깨짐");
    const before = JSON.stringify({ ...window.localStorage });
    const writes = [vi.spyOn(Storage.prototype, "setItem"), vi.spyOn(Storage.prototype, "removeItem"), vi.spyOn(Storage.prototype, "clear")];
    open();
    cleanup();
    for (const write of writes) expect(write).not.toHaveBeenCalled();
    expect(JSON.stringify({ ...window.localStorage })).toBe(before);
  });

  test.each(["storage", "pageshow"])("열어 둔 동안 다른 탭에서 제출하면 그 줄이 없어진다(%s)", (event) => {
    save(FIRST, valueOf(RUNNING()));
    save("cbt:gongin-2020-2-1", valueOf(UNTIMED()));
    const container = open();
    expect(listed(container)).toHaveLength(2);
    save(FIRST, valueOf(SUBMITTED()));
    act(() => void window.dispatchEvent(new Event(event)));
    expect(listed(container).map(([href]) => href)).toEqual(["/gongin/2020/2-1/cbt"]);
  });
});

test("종목 홈에는 풀던 것이 있어도 그 글이 없고 서버에서 그린 것 그대로다. 늦게 나오는 것이 회차 목록을 밀지 않는다", async () => {
  save(FIRST, valueOf(RUNNING()));
  save("cbt:gongin-2016-2-1", valueOf(PAUSED()));
  const element = await ExamPage(pageProps({ exam: EXAM_ID }));
  const html = renderToString(element);
  const { container } = render(element);
  expect(container.textContent).not.toMatch(ONGOING_WORDS);
  expect(container.querySelector("main")?.outerHTML).toBe(new DOMParser().parseFromString(html, "text/html").querySelector("main")?.outerHTML);
});

test("홈의 제목 바로 아래에 사이트 설명이 한 번 있다", () => {
  const { container } = render(<HomePage />);
  expect(container.querySelector("h1")?.nextElementSibling?.textContent).toBe(SITE_DESCRIPTION);
  expect(container.textContent?.split(SITE_DESCRIPTION)).toHaveLength(2);
});
