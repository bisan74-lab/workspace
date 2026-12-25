import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import CbtPage, * as cbtPage from "@/app/[exam]/[year]/[session]/cbt/page";
import type { SessionFile } from "@/lib/content";
import {
  editJson,
  EXAM_ID,
  FORBIDDEN_EXPRESSIONS,
  LOCKED_MARK,
  makeLockedRound,
  makeOneRound,
  makeTempRoot,
  pageProps,
  REAL_EXAMS_DIR,
  removeDir,
  RENDER_CASES,
  setExamsDir,
} from "./exams/helpers";
import { expectSameText } from "./question-helpers";

// 푸는 화면 `/<종목>/<연도>/<차수>-<교시>/cbt`(W-2b-1). 글은 실제 2026년 200문항으로, 드문 꼴은 지어낸 예로 본다.

const SEGMENTS = ["1-1", "2-1", "2-2"] as const;
const COUNTS = { "1-1": 80, "2-1": 80, "2-2": 40 };
const NAMES = { "1-1": "1차 1교시", "2-1": "2차 1교시", "2-2": "2차 2교시" };
const KEY = "cbt:gongin-2026-1-1";

let root = "";
let one = "";
let locked = "";
let cases = "";

beforeAll(() => {
  root = makeTempRoot("cbt-page");
  one = makeOneRound(path.join(root, "one"));
  locked = makeLockedRound(path.join(root, "locked"));
  cases = makeOneRound(path.join(root, "cases"));
  editJson(cases, `${EXAM_ID}/2026/1-1.json`, (draft) => {
    RENDER_CASES.forEach((question, i) => {
      draft.questions[i] = { ...question, number: i + 1 };
    });
  });
  // jsdom에는 창을 여닫는 메서드와 화면을 미는 메서드가 없다. 진짜 브라우저의 동작은 검증 때 CDP로 본다.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  Element.prototype.scrollIntoView = function () {};
});

afterAll(() => {
  removeDir(root);
});

beforeEach(() => {
  setExamsDir(one);
  window.localStorage.clear();
  // 앞 테스트가 남긴 뒤로 가기 층(W-2c)과 거기서 내려오던 일을 치운다.
  window.history.pushState(null, "");
});

afterEach(() => {
  vi.restoreAllMocks();
  setExamsDir(null);
});

const props = (exam: string, year: string, session: string) => pageProps({ exam, year, session });
const page = (segment = "1-1") => CbtPage(props(EXAM_ID, "2026", segment));
/** 저장된 그대로 연다. */
const openPage = async (segment?: string) => render(await page(segment)).container;
/** 열고, 시작 화면이면 시간 없이 시작한다. 시계는 `cbt-clock.test.tsx`가 본다. */
async function show(segment?: string): Promise<HTMLElement> {
  const container = await openPage(segment);
  const start = screen.queryByRole("button", { name: "시간 없이 풀기" });
  if (start !== null) fireEvent.click(start);
  return container;
}

function sourceFile(segment: string): SessionFile {
  return JSON.parse(readFileSync(path.join(REAL_EXAMS_DIR, EXAM_ID, "2026", `${segment}.json`), "utf8"));
}

function radio(container: HTMLElement, number: number, choice: number): HTMLInputElement {
  const found = container.querySelector<HTMLInputElement>(`input[name="q-${number}"][value="${choice}"]`);
  if (found === null) throw new Error(`${number}번의 ${choice}번 라디오가 없다`);
  return found;
}

const names = (container: HTMLElement, number: number) =>
  [1, 2, 3, 4, 5].map((choice) => radio(container, number, choice).getAttribute("aria-label") ?? "");
const visible = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("form:not([hidden]) [data-item]:not([hidden]) article"), (article) => article.id);
const checked = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLInputElement>("input:checked"), (input) => `${input.name}=${input.value}`);
const stored = (key = KEY) => JSON.parse(window.localStorage.getItem(key) ?? "null");
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
/** 답안 표의 단추. 창이 닫혀 있어도 찾는다. */
const cell = (name: string) => screen.getByRole("button", { name, hidden: true });

describe.each(SEGMENTS)("/gongin/2026/%s/cbt", (segment) => {
  test("모든 문항의 글이 교시 파일과 한 글자도 다르지 않고, 문항마다 출처와 라디오 다섯이 있다", async () => {
    const container = await show(segment);
    const { questions } = sourceFile(segment);
    const articles = Array.from(container.querySelectorAll("article"));
    expect(articles.map((article) => article.id)).toEqual(
      Array.from({ length: COUNTS[segment] }, (_, i) => `q-${i + 1}`),
    );
    questions.forEach((question, i) => {
      expect(expectSameText(articles[i], question)).toBeGreaterThanOrEqual(6);
      expect(articles[i].lastElementChild?.textContent).toBe(
        `출처: 2026년 제37회 공인중개사 ${NAMES[segment]} ${question.number}번, 한국산업인력공단`,
      );
      const radios = Array.from(articles[i].querySelectorAll("input"));
      expect(radios.map(({ type, name, value }) => [type, name, value])).toEqual(
        ["1", "2", "3", "4", "5"].map((value) => ["radio", `q-${question.number}`, value]),
      );
      expect(within(articles[i]).getByRole("group", { name: `${question.number}번 보기`, hidden: true }).tagName).toBe(
        "FIELDSET",
      );
    });
  });

  test("한 문항만 보이고, 과목마다 묶인 번호 단추가 있고, 교시 쪽으로 가는 링크가 있다", async () => {
    const container = await show(segment);
    expect(visible(container)).toEqual(["q-1"]);
    for (const subject of sourceFile(segment).subjects) {
      const group = screen.getByRole("region", { name: subject.name, hidden: true });
      expect(within(group).getAllByRole("button", { hidden: true }).map((button) => button.textContent)).toEqual(
        Array.from({ length: subject.to - subject.from + 1 }, (_, i) => `${subject.from + i}–`),
      );
    }
    expect(screen.getByRole("link", { name: `← ${NAMES[segment]} 문제 읽기` }).getAttribute("href")).toBe(
      `/gongin/2026/${segment}`,
    );
    expect(screen.getAllByRole("heading", { level: 1 }).map((heading) => heading.textContent)).toEqual([
      `2026년 제37회 공인중개사 ${NAMES[segment]} 풀기`,
    ]);
  });

  test("검색에 나오지 않게 한다", async () => {
    const metadata = await cbtPage.generateMetadata(props(EXAM_ID, "2026", segment));
    expect(metadata.robots).toEqual({ index: false });
    expect(metadata.title).toBe(`2026년 제37회 공인중개사 ${NAMES[segment]} 풀기`);
  });
});

describe("주소와 새지 않는 것", () => {
  test("미리 만드는 것은 무료 회차의 교시뿐이다", () => {
    const expected = SEGMENTS.map((session) => ({ exam: EXAM_ID, year: "2026", session }));
    expect(cbtPage.generateStaticParams()).toEqual(expected);
    setExamsDir(locked);
    expect(cbtPage.generateStaticParams()).toEqual(expected);
    expect(cbtPage.dynamicParams).toBe(false);
  });

  test.each([
    ["2025", "1-1"],
    ["2025", "2-1"],
    ["2025", "2-2"],
    ["2026", "1-2"],
  ])("잠긴 회차와 없는 교시 /gongin/%s/%s/cbt는 없는 주소 화면으로 넘긴다", async (year, session) => {
    setExamsDir(locked);
    await expect(CbtPage(props(EXAM_ID, year, session))).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
    expect(await cbtPage.generateMetadata(props(EXAM_ID, year, session))).toEqual({});
  });

  test("잠긴 회차의 글이 섞이지 않고, 정답을 모두 바꿔도 쪽이 그대로다", async () => {
    const html = async () => Promise.all(SEGMENTS.map(async (segment) => renderToString(await page(segment))));
    const before = await html();
    setExamsDir(locked);
    const withLocked = await html();
    expect(withLocked).toEqual(before);
    expect(withLocked.join("")).not.toContain(LOCKED_MARK);
    const changed = makeOneRound(path.join(root, "changed"));
    editJson(changed, `${EXAM_ID}/2026/answers.json`, (draft) => {
      for (const session of draft.sessions) {
        session.answers = session.answers.map((answer: number[]) => [(answer[0] % 5) + 1]);
      }
    });
    setExamsDir(changed);
    expect(await html()).toEqual(before);
  });

  test("문항 밖의 글에 쓰면 안 되는 표현과 채점·정답 이야기가 없고, 자바스크립트가 없을 때의 안내가 있다", async () => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(await page());
    expect(container.querySelector("noscript")?.textContent).toContain("1차 1교시 문제 읽기");
    container.querySelectorAll("article").forEach((article) => article.remove());
    // 출처 표시의 「… 최종정답」은 저작물의 이름이다.
    container.querySelector('[aria-labelledby="source-heading"]')?.remove();
    // 글을 이어 붙이면 `…규정`과 `답 지우기`가 만나 없는 낱말이 생긴다. 요소마다 띄워 본다.
    const text = container.innerHTML.replaceAll(/<[^>]*>/g, " ");
    expect(text).toContain("답 지우기");
    expect(text).not.toMatch(FORBIDDEN_EXPRESSIONS);
    expect(text).not.toMatch(/채점|정답|점수|준비 중|예정/);
  });
});

describe("라디오의 이름", () => {
  test("번호와 보기의 글이다", async () => {
    const container = await show();
    const { choices } = sourceFile("1-1").questions[0];
    expect(names(container, 1)).toEqual(choices.map((choice, i) => `${"①②③④⑤"[i]} ${choice}`));
  });

  test("33번: 수식을 말로 풀고 다섯이 서로 다르다", async () => {
    const container = await show();
    const found = names(container, 33);
    expect(found[4]).toBe(
      "⑤ 분수 시작 분자 1 분모 괄호 열고 1 더하기 0.05 나누기 12 괄호 닫고 지수 시작 12 곱하기 10 지수 끝 분수 끝 곱하기 100,000,000",
    );
    expect(new Set(found.map((name) => name.replaceAll(/[^가-힣0-9A-Za-z]/g, ""))).size).toBe(5);
    expect(found.join("")).not.toMatch(/33번 수식|[\\${]/);
  });

  test("열 머리글이 있는 보기는 머리글과 칸을 차례로 읽는다", async () => {
    setExamsDir(cases);
    const container = await show();
    expect(names(container, 6)[0]).toBe("① 바람의 세기 세짐 물결의 높이 높아짐");
    expect(names(container, 7)[2]).toBe("③ 셈 a 지수 시작 2 지수 끝 까닭 짧은 까닭 개수 3개");
  });

  test("보기 안에 `tabindex`로 만든 초점 자리가 없다", async () => {
    setExamsDir(cases);
    expect((await show()).querySelectorAll("fieldset [tabindex]")).toHaveLength(0);
  });

  // 크롬은 넘친 줄을 Tab 자리로 만든다. jsdom은 자리를 재지 않으므로 여기서는 클래스만 지키고, 실제 멈춤은 브라우저로 본다.
  test("긴 수식이 든 줄은 먼저 줄을 바꾸고, 그래도 넘치면 밀린다", async () => {
    const container = await show();
    for (const choice of [1, 2, 3, 4, 5]) {
      const row = radio(container, 33, choice).closest("label");
      expect(row?.classList.contains("flex-wrap")).toBe(true);
      expect(row?.classList.contains("overflow-x-auto")).toBe(true);
    }
    expect(radio(container, 1, 1).closest("label")?.classList.contains("flex-wrap")).toBe(false);
  });

  // 단추 줄에 가리지 않게 하는 여백은 `globals.css`가 이 표식이 있는 쪽에만 준다. 실제로 가리는지는 브라우저로 본다.
  test("아래에 붙은 단추 줄에 표식이 있고, 스타일이 그 표식으로 화면 아래의 여백을 준다", async () => {
    await show();
    const bar = screen.getByRole("navigation", { name: "문항 이동" });
    expect(bar.closest("[data-bottom-bar]")?.classList.contains("sticky")).toBe(true);
    const css = readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");
    expect(css).toMatch(/html:has\(\[data-bottom-bar\]\) \{\s*scroll-padding-bottom: 8rem;/);
    // 글자를 크게 키워 단추 셋이 한 줄에 들어가지 않으면 잘리지 않고 다음 줄로 간다. 실제 폭은 브라우저로 본다.
    expect(bar.classList.contains("flex-wrap")).toBe(true);
  });
});

describe("고르기", () => {
  test("고른 답이 저장되고 답안 표에 나온다. 지운 바로 다음에 같은 보기를 다시 고를 수 있다", async () => {
    const container = await show();
    fireEvent.click(radio(container, 1, 4));
    expect(stored().answers).toEqual({ 1: 4 });
    expect(cell("1번, 4번 고름").textContent).toBe("1④");
    expect(cell("2번, 답 없음")).toBeDefined();
    expect(screen.getByText("답한 문항 1개, 남은 문항 79개")).toBeDefined();

    press("답 지우기");
    expect(checked(container)).toEqual([]);
    expect(stored().answers).toEqual({});
    fireEvent.click(radio(container, 1, 4));
    expect(checked(container)).toEqual(["q-1=4"]);
    expect(stored().answers).toEqual({ 1: 4 });
  });

  test("보기의 글을 눌러도, 표로 된 보기의 칸을 눌러도 골라진다", async () => {
    setExamsDir(cases);
    const container = await show();
    fireEvent.click(radio(container, 1, 2).closest("label")?.lastElementChild as Element);
    fireEvent.click(radio(container, 6, 3).closest("tr")?.lastElementChild as Element);
    expect(checked(container)).toEqual(["q-1=2", "q-6=3"]);
    expect(stored().answers).toEqual({ 1: 2, 6: 3 });
  });

  // 브라우저는 라디오만 보이게 밀어 긴 보기의 아래쪽이 단추 줄에 가린다. 실제 자리는 브라우저로 본다.
  test("글쇠로 간 보기는 줄 전체가 보이게 민다", async () => {
    const container = await show();
    const scrolled: Element[] = [];
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) {
      scrolled.push(this);
    });
    fireEvent.keyDown(document.body, { key: "Tab" });
    act(() => radio(container, 1, 3).focus());
    expect(scrolled).toEqual([radio(container, 1, 3).closest("label")]);
  });

  test("폼이 보내지지 않는다: 모든 단추가 `type=\"button\"`이고 기본 단추는 꺼져 있다", async () => {
    const container = await show();
    const others = Array.from(container.querySelectorAll("button")).filter((button) => button.type !== "button");
    expect(others.map((button) => [button.type, button.disabled, button.hidden])).toEqual([["submit", true, true]]);
    expect(fireEvent.submit(container.querySelector("form") as HTMLFormElement)).toBe(false);
  });
});

describe("이동", () => {
  test("이전과 다음, 처음과 끝, 초점", async () => {
    const container = await show("2-2");
    const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
    expect(button("이전").disabled).toBe(true);
    press("다음");
    expect(visible(container)).toEqual(["q-2"]);
    expect(document.activeElement?.id).toBe("q-2-heading");
    press("이전");
    expect(visible(container)).toEqual(["q-1"]);

    press(/^답안 표/);
    expect(document.activeElement).toBe(cell("1번, 답 없음"));
    fireEvent.click(cell("40번, 답 없음"));
    expect(visible(container)).toEqual(["q-40"]);
    expect(document.activeElement?.id).toBe("q-40-heading");
    expect(container.querySelectorAll("dialog[open]")).toHaveLength(0);
    expect(button("다음").disabled).toBe(true);
  });
});

describe("이어 풀기", () => {
  test("다시 열면 답과 보던 문항이 그대로다. 다른 교시에는 나오지 않는다", async () => {
    const first = { container: await show(), unmount: cleanup };
    for (const [number, choice] of [[1, 4], [2, 1], [3, 5]]) fireEvent.click(radio(first.container, number, choice));
    fireEvent.click(cell("20번, 답 없음"));
    first.unmount();

    const again = render(await page());
    expect(checked(again.container)).toEqual(["q-1=4", "q-2=1", "q-3=5"]);
    expect(visible(again.container)).toEqual(["q-20"]);
    again.unmount();

    const other = await show("2-1");
    expect(checked(other)).toEqual([]);
    expect(visible(other)).toEqual(["q-1"]);
  });

  test("처음부터는 확인을 받은 뒤에만 그 교시를 지운다", async () => {
    window.localStorage.setItem("cbt:gongin-2026-2-1", "남는 값");
    window.localStorage.setItem(KEY, '{"v":1,"answers":{"1":4},"current":20}');
    const container = await show();
    press(/^답안 표/);
    press("처음부터");
    expect(container.textContent).toContain("이 교시의 고른 답과 시간을 모두 지우고 시작 화면으로 갑니다. 지운 것은 되돌릴 수 없습니다.");
    press("돌아가기");
    expect(stored().answers).toEqual({ 1: 4 });
    press("처음부터");
    press("모두 지우기");
    expect(window.localStorage.getItem(KEY)).toBeNull();
    expect(window.localStorage.getItem("cbt:gongin-2026-2-1")).toBe("남는 값");
    expect(checked(container)).toEqual([]);
    expect(visible(container)).toEqual([]);
    expect(document.activeElement?.textContent).toBe("시작하기 전에");
    press("시간 없이 풀기");
    expect(visible(container)).toEqual(["q-1"]);
  });

  /** 서버의 HTML을 먼저 놓고 `before`를 한 뒤 자바스크립트를 붙인다. */
  async function hydrate(before: (container: HTMLElement) => void): Promise<HTMLElement> {
    const element = await page();
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderToString(element);
    before(container);
    const errors: unknown[] = [];
    const app = await act(async () => hydrateRoot(container, element, { onRecoverableError: (error) => errors.push(error) }));
    expect(errors).toEqual([]);
    onHydrated.push(() => {
      act(() => app.unmount());
      container.remove();
    });
    return container;
  }
  const onHydrated: (() => void)[] = [];
  afterEach(() => {
    onHydrated.splice(0).forEach((stop) => stop());
  });

  test("자바스크립트가 붙기 전에 고른 답을 저장한다. 그것만으로는 시작한 것이 아니고, 시작하면 남아 있다", async () => {
    const container = await hydrate((html) => {
      expect(visible(html)).toEqual(["q-1"]);
      radio(html, 1, 4).checked = true;
    });
    expect(visible(container)).toEqual([]);
    expect(stored()).toMatchObject({ answers: { 1: 4 }, run: null });
    expect(screen.getByText("이미 고른 답 1개가 있습니다. 시작하면 그대로 이어집니다.")).toBeDefined();
    press("시간 없이 풀기");
    expect(visible(container)).toEqual(["q-1"]);
    expect(checked(container)).toEqual(["q-1=4"]);
    expect(stored().answers).toEqual({ 1: 4 });
    expect(cell("1번, 4번 고름")).toBeDefined();
  });

  test("저장에 이미 답이 있으면 저장이 이기고 화면도 같아진다", async () => {
    window.localStorage.setItem(KEY, '{"v":2,"answers":{"1":2},"current":3,"run":{"state":"untimed"}}');
    const container = await hydrate((html) => {
      radio(html, 1, 4).checked = true;
    });
    expect(checked(container)).toEqual(["q-1=2"]);
    expect(stored()).toMatchObject({ answers: { 1: 2 }, current: 3 });
    expect(visible(container)).toEqual(["q-3"]);
  });

  test("다른 탭에서 바꾼 답이 화면에도 칠해진다", async () => {
    const container = await show();
    window.localStorage.setItem(KEY, '{"v":2,"answers":{"2":5},"current":9,"run":{"state":"untimed"}}');
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    });
    expect(checked(container)).toEqual(["q-2=5"]);
    expect(visible(container)).toEqual(["q-1"]);
  });
});

describe("저장이 막힌 때", () => {
  test("고르기와 이동이 되고, 저장되지 않는다고 알린다", async () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("막음", "SecurityError");
    });
    const container = await show();
    expect(screen.getByRole("status").textContent).toContain("이 브라우저에는 답이 저장되지 않습니다");
    fireEvent.click(radio(container, 1, 4));
    press("다음");
    expect(checked(container)).toEqual(["q-1=4"]);
    expect(visible(container)).toEqual(["q-2"]);
  });

  test("저장되는 때는 알리는 글이 없다", async () => {
    await show();
    expect(screen.getByRole("status").textContent).toBe("");
  });
});
