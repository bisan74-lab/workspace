import path from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import CbtPage from "@/app/[exam]/[year]/[session]/cbt/page";
import { DIVIDED_SESSIONS, EXAM_ID, makeInventedRound, makeTempRoot, pageProps, removeDir, setExamsDir } from "./exams/helpers";

// 푸는 화면의 뒤로 가기(W-2c). 문항과 정답은 모두 지어낸 것이다.
// jsdom의 기록은 진짜로 앞뒤로 움직이고 `popstate`도 온다. 스크롤과 브라우저가 건너뛰는 기록은 여기서 볼 수 없다.

const PAGE = "/gongin/2020/1-1/cbt";
const KEY = "cbt:gongin-2020-1-1";
const MINUTE = 60_000;

let root = "";

beforeAll(() => {
  root = makeTempRoot("cbt-back");
  makeInventedRound(path.join(root, "2020"), 2020, DIVIDED_SESSIONS);
  setExamsDir(path.join(root, "2020"));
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
  setExamsDir(null);
  removeDir(root);
});

beforeEach(() => {
  window.localStorage.clear();
  // 회차 쪽에서 푸는 화면으로 온 것처럼 기록을 새로 놓는다. 앞 테스트의 앞으로 가기 기록은 사라진다.
  window.history.pushState(null, "", "/gongin/2020");
  window.history.pushState(null, "", PAGE);
  vi.stubGlobal("fetch", async () => Response.json({ answers: Array.from({ length: 80 }, (_, i) => [(i % 5) + 1]) }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function load(): Promise<HTMLElement> {
  cleanup();
  const page = await CbtPage(pageProps({ exam: EXAM_ID, year: "2020", session: "1-1" }));
  return act(async () => render(page).container);
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => act(async () => void fireEvent.click(button(name)));
const pick = (number: number, choice: number) =>
  fireEvent.click(document.querySelector(`input[name="q-${number}"][value="${choice}"]`) as Element);
const visible = () =>
  Array.from(document.querySelectorAll("form:not([hidden]) [data-item]:not([hidden]) article"), ({ id }) => id);
const panelTitle = () => document.querySelector("[data-panel]:not([hidden]) h2")?.textContent ?? null;
const panelText = () => document.querySelector("[data-panel]:not([hidden])")?.textContent ?? "";
const dialog = () => screen.queryByRole("dialog");
const stored = () => JSON.parse(window.localStorage.getItem(KEY) ?? "null");
const store = (value: object) => window.localStorage.setItem(KEY, JSON.stringify({ v: 2, answers: {}, current: 1, ...value }));
const onLayer = () => window.history.state?.cbtLayer === true;
const ASKING = "나갈까요?";

/** 브라우저의 뒤로(-1)·앞으로(1). 화면이 다 바뀔 때까지 기다린다. */
const travel = (step: number) =>
  act(async () => {
    const moved = new Promise((resolve) => window.addEventListener("popstate", resolve, { once: true }));
    window.history.go(step);
    await moved;
  });

/** 스스로 층에서 내려올 때까지 기다린 뒤, 거기서 뒤로 한 번이면 쪽을 떠나는지 본다. */
async function leavesAtOnce(): Promise<void> {
  await waitFor(() => expect(onLayer()).toBe(false));
  expect(window.location.pathname).toBe(PAGE);
  const title = panelTitle();
  await travel(-1);
  expect(window.location.pathname).toBe("/gongin/2020");
  expect(panelTitle()).toBe(title);
}

describe("푸는 중", () => {
  test("뒤로 한 번이면 나갈지 묻고, 한 번 더면 쪽을 떠난다", async () => {
    await load();
    await press("시간 재고 풀기");
    pick(1, 4);
    await press("다음");
    await travel(-1);
    expect(panelTitle()).toBe(ASKING);
    expect(document.activeElement?.textContent).toBe(ASKING);
    expect(visible()).toEqual([]);
    expect(panelText()).toMatch(/남은 시간 (100:00|99:5\d)/);
    expect(panelText()).toContain("고른 답은 이 브라우저에 남아 있습니다");
    expect(screen.getAllByRole("button").map(({ textContent }) => textContent)).toEqual(["계속 풀기"]);
    for (const name of ["멈추고 나가기", "그냥 나가기"]) {
      expect(screen.getByRole("link", { name }).getAttribute("href")).toBe("/gongin/2020");
    }
    await travel(-1);
    expect(window.location.pathname).toBe("/gongin/2020");
    expect(stored()).toMatchObject({ answers: { 1: 4 }, current: 2, run: { state: "running" } });
  });

  test("앞으로 가거나 계속 풀기를 누르면 보던 문항으로 이어지고, 여러 번 오가도 층은 하나다", async () => {
    await load();
    const before = window.history.length;
    await press("시간 재고 풀기");
    pick(1, 4);
    await press("다음");
    await press("다음");
    expect(window.history.length).toBe(before + 1);
    const { endsAt } = stored().run;
    for (let i = 0; i < 3; i += 1) {
      await travel(-1);
      await travel(1);
      expect(visible()).toEqual(["q-3"]);
      expect(document.activeElement?.id).toBe("q-3-heading");
      await travel(-1);
      expect(panelTitle()).toBe(ASKING);
      await press("계속 풀기");
      expect(visible()).toEqual(["q-3"]);
      expect(onLayer()).toBe(true);
      pick(3, 2);
    }
    expect(window.history.length).toBe(before + 1);
    expect(stored()).toMatchObject({ answers: { 1: 4, 3: 2 }, current: 3, run: { state: "running", endsAt } });
  });

  test("이어 열었을 때는 누르기 전에 층을 쌓지 않고, 처음 누를 때 하나 쌓는다", async () => {
    store({ current: 5, run: { state: "running", endsAt: Date.now() + 30 * MINUTE } });
    await load();
    const before = window.history.length;
    expect(visible()).toEqual(["q-5"]);
    expect(onLayer()).toBe(false);
    pick(5, 1);
    expect(onLayer()).toBe(true);
    expect(window.history.length).toBe(before + 1);
    // 층 위에서 새로 고친 때.
    await load();
    await press("다음");
    expect(window.history.length).toBe(before + 1);
    await travel(-1);
    expect(panelTitle()).toBe(ASKING);
  });

  test("누르지 않고 뒤로 가면 묻지 않고 떠난다. 링크를 누를 때는 층을 쌓지 않는다", async () => {
    store({ run: { state: "untimed" } });
    await load();
    const link = screen.getByRole("link", { name: /문제 읽기/ });
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    expect(onLayer()).toBe(false);
    await travel(-1);
    expect(panelTitle()).toBeNull();
    expect(visible()).toEqual(["q-1"]);
  });

  test("시간 없이 풀 때는 멈추고 나가기와 남은 시간이 없다", async () => {
    await load();
    await press("시간 없이 풀기");
    await travel(-1);
    expect(panelTitle()).toBe(ASKING);
    expect(panelText()).not.toMatch(/남은 시간|시간이/);
    expect(screen.queryByRole("link", { name: "멈추고 나가기" })).toBeNull();
    expect(screen.getByRole("link", { name: "그냥 나가기" })).toBeDefined();
  });

  test("멈추고 나가기는 그때의 시간으로 멈춰 둔다. 그냥 나가기는 시계를 세우지 않는다", async () => {
    for (const [name, state] of [
      ["그냥 나가기", "running"],
      ["멈추고 나가기", "paused"],
    ]) {
      store({ run: { state: "running", endsAt: Date.now() + 30 * MINUTE } });
      await load();
      await press("다음");
      await travel(-1);
      const link = screen.getByRole("link", { name });
      // 링크를 따라가는 것은 라우터의 일이라 여기서는 막는다.
      window.addEventListener("click", (event) => event.preventDefault(), { once: true, capture: true });
      await act(async () => void fireEvent.click(link));
      expect(stored().run.state).toBe(state);
    }
    expect(stored().run.left).toBeGreaterThan(29 * MINUTE);
    expect(panelTitle()).toBe("멈췄습니다");
  });

  test("저장이 막힌 브라우저에서는 오가는 동안 답이 남고, 나가면 사라진다고 말한다", async () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("막음", "SecurityError");
    });
    await load();
    await press("시간 재고 풀기");
    pick(1, 4);
    await press("다음");
    await travel(-1);
    expect(panelText()).toContain("나가면 고른 답이 사라집니다.");
    expect(panelText()).not.toContain("남아 있");
    await travel(1);
    expect(visible()).toEqual(["q-2"]);
    expect(document.querySelector<HTMLInputElement>('input[name="q-1"]:checked')?.value).toBe("4");
    expect(button(/^답안 표/).textContent).toContain("1/80 답함");
  });
});

describe("묻는 화면에서 시간이 끝난 때 (W-5c)", () => {
  /** 묻는 화면을 열고, 준 것에 초점을 둔 채 시간이 끝나게 한다. */
  async function end(name: string): Promise<void> {
    store({ run: { state: "running", endsAt: Date.now() + 5 * MINUTE } });
    await load();
    await press("다음");
    await travel(-1);
    screen.getByRole("link", { name }).focus();
    expect(panelText()).not.toContain("끝났습니다");
    const now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now + 6 * MINUTE);
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
  }

  test("멈추고 나가기가 사라지고 끝났다고 말한다. 거기 있던 초점은 계속 풀기로 간다", async () => {
    await end("멈추고 나가기");
    expect(screen.queryByRole("link", { name: "멈추고 나가기" })).toBeNull();
    expect(panelText()).toContain("시험 시간이 끝났습니다. 나가도 고른 답은 이 브라우저에 남아 있습니다.");
    expect(document.activeElement).toBe(button("계속 풀기"));
  });

  test("다른 것에 있던 초점은 그대로다", async () => {
    await end("그냥 나가기");
    expect(screen.queryByRole("link", { name: "멈추고 나가기" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "그냥 나가기" }));
  });
});

describe("창", () => {
  test.each(["제출", /^답안 표/])("%s 창이 열린 채 뒤로 가면 창이 닫히고 묻는 화면이 보인다", async (name) => {
    await load();
    await press("시간 없이 풀기");
    await press(name);
    expect(dialog()).not.toBeNull();
    await travel(-1);
    expect(dialog()).toBeNull();
    expect(panelTitle()).toBe(ASKING);
    await press("계속 풀기");
    expect(dialog()).toBeNull();
    expect(visible()).toEqual(["q-1"]);
  });

  test("묻는 동안 시간이 끝나면 계속 풀기 뒤에 끝났다는 창이 뜨고, 그 창에서 뒤로 가도 고른 것으로 치지 않는다", async () => {
    store({ run: { state: "running", endsAt: Date.now() + 5 * MINUTE } });
    await load();
    await press("다음");
    await travel(-1);
    const now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now + 6 * MINUTE);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(panelText()).toContain("남은 시간 00:00");
    expect(panelText()).toContain("시험 시간이 끝났습니다.");
    expect(dialog()).toBeNull();
    for (let i = 0; i < 2; i += 1) {
      await press("계속 풀기");
      expect(dialog()?.textContent).toContain("시험 시간이 끝났습니다");
      await travel(-1);
      expect(panelTitle()).toBe(ASKING);
      expect(stored().run.state).toBe("running");
    }
  });
});

describe("층이 없는 화면에서는 뒤로 한 번에 떠난다", () => {
  test("시작", async () => {
    await load();
    await leavesAtOnce();
  });

  test("멈춤", async () => {
    await load();
    await press("시간 재고 풀기");
    await press("멈추기");
    await leavesAtOnce();
  });

  test("멈추자마자 계속을 눌러도, 스스로 내려온 것을 뒤로 간 것으로 읽지 않는다", async () => {
    await load();
    await press("시간 재고 풀기");
    const moved = new Promise((resolve) => window.addEventListener("popstate", resolve, { once: true }));
    fireEvent.click(button("멈추기"));
    fireEvent.click(button("계속"));
    await act(async () => void (await moved));
    expect(panelTitle()).toBeNull();
    expect(visible()).toEqual(["q-1"]);
    await press("다음");
    await travel(-1);
    expect(panelTitle()).toBe(ASKING);
  });

  test("처음부터", async () => {
    await load();
    await press("시간 없이 풀기");
    await press(/^답안 표/);
    await press("처음부터");
    await press("모두 지우기");
    expect(panelTitle()).toBe("시작하기 전에");
    await leavesAtOnce();
  });

  test("제출", async () => {
    await load();
    await press("시간 없이 풀기");
    await press("제출");
    await press("제출하기");
    expect(panelTitle()).toBe("채점 결과");
    await waitFor(() => expect(onLayer()).toBe(false));
    // 결과 화면에서 무엇을 눌러도 층이 생기지 않는다.
    await press("다시 풀기");
    await press("돌아가기");
    await leavesAtOnce();
  });

  test("다른 탭에서 제출한 때. 묻는 화면에 있었어도 결과가 보인다", async () => {
    for (const asking of [false, true]) {
      window.history.pushState(null, "", "/gongin/2020");
      window.history.pushState(null, "", PAGE);
      window.localStorage.clear();
      await load();
      await press("시간 없이 풀기");
      if (asking) await travel(-1);
      store({ run: { state: "submitted", at: 1000, elapsed: null, late: false } });
      await act(async () => void window.dispatchEvent(new StorageEvent("storage", { key: KEY })));
      expect(panelTitle()).toBe("채점 결과");
      await leavesAtOnce();
    }
  });

  test("묻는 동안 다른 탭에서 지우고 새로 시작해도 새 풀이에서 묻지 않는다", async () => {
    await load();
    await press("시간 없이 풀기");
    await travel(-1);
    const changed = () => act(async () => void window.dispatchEvent(new StorageEvent("storage", { key: KEY })));
    window.localStorage.clear();
    await changed();
    expect(panelTitle()).toBe("시작하기 전에");
    store({ run: { state: "untimed" } });
    await changed();
    expect(panelTitle()).toBeNull();
    expect(visible()).toEqual(["q-1"]);
  });

  test("결과에서 앞으로 가도 층에 머물지 않는다", async () => {
    await load();
    await press("시간 없이 풀기");
    await press("제출");
    await press("제출하기");
    await waitFor(() => expect(onLayer()).toBe(false));
    await travel(1);
    expect(panelTitle()).toBe("채점 결과");
    await leavesAtOnce();
  });
});

describe("채점한 문항", () => {
  beforeEach(() => store({ answers: { 1: 1, 2: 1 }, run: { state: "submitted", at: 1000, elapsed: null, late: false } }));

  test("뒤로 가면 결과 화면이고 초점이 제목에 있다. 거기서 한 번에 떠난다", async () => {
    await load();
    const before = window.history.length;
    for (const name of ["2번", "1번부터 모두 보기"]) {
      await press(name);
      await press("다음");
      expect(onLayer()).toBe(true);
      await travel(-1);
      expect(panelTitle()).toBe("채점 결과");
      expect(document.activeElement?.textContent).toBe("채점 결과");
      expect(visible()).toEqual([]);
    }
    expect(window.history.length).toBe(before + 1);
    await leavesAtOnce();
  });

  test("결과로 돌아가기와 새로 고침 뒤에도 한 번에 떠난다", async () => {
    await load();
    await press("2번");
    await press("결과로 돌아가기");
    await leavesAtOnce();
    await travel(1);
    await press("2번");
    expect(onLayer()).toBe(true);
    await load();
    expect(panelTitle()).toBe("채점 결과");
    await leavesAtOnce();
  });
});
