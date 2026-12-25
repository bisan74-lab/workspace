import path from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import CbtPage from "@/app/[exam]/[year]/[session]/cbt/page";
import { EXAM_ID, makeInventedRound, makeTempRoot, pageProps, removeDir, setExamsDir } from "./exams/helpers";

// 푸는 화면의 시작, 시계, 멈추기, 제출(W-2b-2). 문항은 모두 지어낸 것이고, 1차는 100분·80문항, 2차는 150분·120문항이다.
// 시각은 가짜 시계로 옮긴다. `setSystemTime`은 째깍 없이 시각만 바꾼다(숨은 탭, 닫아 둔 쪽과 같다).

const KEY = "cbt:gongin-2016-1-1";
const MINUTE = 60_000;
const START = Date.UTC(2026, 0, 2, 3);
const at = (minutes: number) => vi.setSystemTime(START + minutes * MINUTE);
const seconds = (count: number) => act(() => vi.advanceTimersByTime(count * 1000));

let root = "";

beforeAll(() => {
  root = makeInventedRound(path.join(makeTempRoot("cbt-clock"), "exams"));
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
  removeDir(path.dirname(root));
});

beforeEach(() => {
  setExamsDir(root);
  window.localStorage.clear();
  // 앞 테스트가 남긴 뒤로 가기 층(W-2c)과 거기서 내려오던 일을 치운다.
  window.history.pushState(null, "");
  vi.useFakeTimers();
  at(0);
  // 채점은 `cbt-result.test.tsx`가 본다. 여기서는 정답이 오지 않은 채로 둔다.
  vi.stubGlobal("fetch", () => new Promise(() => {}));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setExamsDir(null);
});

const load = async (segment = "1-1") =>
  render(await CbtPage(pageProps({ exam: EXAM_ID, year: "2016", session: segment }))).container;
/** 쪽을 닫고 다시 연다. */
const reopen = () => {
  cleanup();
  return load();
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const has = (name: string) => screen.queryByRole("button", { name }) !== null;
const clock = (container: HTMLElement) => container.querySelector("[data-clock]")?.textContent ?? null;
const stored = () => JSON.parse(window.localStorage.getItem(KEY) ?? "null");
const pick = (container: HTMLElement, number: number, choice: number) =>
  fireEvent.click(container.querySelector(`input[name="q-${number}"][value="${choice}"]`) as Element);
const visible = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("form:not([hidden]) [data-item]:not([hidden]) article"), ({ id }) => id);
const dialog = () => screen.queryByRole("dialog");
const panel = (container: HTMLElement) => container.querySelector("[data-panel]")?.textContent ?? null;
const status = (container: HTMLElement) => container.querySelector("[data-bottom-bar] [role=status]")?.textContent;
const pageshow = (persisted: boolean) =>
  act(() => void window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted })));

describe("시작", () => {
  test.each([
    { segment: "1-1", head: "시험 시간 100분, 80문항", subjects: 2, first: "남은 시간 100:00" },
    { segment: "2-1", head: "시험 시간 150분, 120문항", subjects: 3, first: "남은 시간 150:00" },
  ])("$segment: 시험 시간·문항 수·과목이 나오고, 누른 때부터 시간이 간다", async ({ segment, head, subjects, first }) => {
    const container = await load(segment);
    expect(visible(container)).toEqual([]);
    expect(screen.getByText(head)).toBeDefined();
    expect(within(container.querySelector("[data-panel]") as HTMLElement).getAllByRole("listitem")).toHaveLength(subjects);
    expect(container.textContent).not.toContain("1교시");
    at(20);
    press("시간 재고 풀기");
    expect(clock(container)).toBe(first);
    expect(visible(container)).toEqual(["q-1"]);
    expect(document.activeElement?.id).toBe("q-1-heading");
  });

  test("시간 없이 풀면 시계, 멈추기, 알림, 끝났다는 창이 없고, 이어 풀기와 제출은 된다", async () => {
    await load();
    press("시간 없이 풀기");
    at(200);
    const container = await reopen();
    seconds(2);
    expect(clock(container)).toBeNull();
    expect(has("멈추기") || has("시계 숨기기")).toBe(false);
    expect(dialog()).toBeNull();
    expect(status(container)).toBeUndefined();
    expect(screen.getByText("시간 없이 푸는 중")).toBeDefined();
    pick(container, 1, 3);
    press("제출");
    press("제출하기");
    expect(panel(container)).toContain("시간 없이 풀었습니다.");
    expect(panel(container)).not.toContain("걸린 시간");
  });

  test("전 판의 저장 값은 답을 잃지 않고 시작 화면으로 열린다", async () => {
    window.localStorage.setItem(KEY, '{"v":1,"answers":{"1":4,"2":5},"current":20}');
    const container = await load();
    expect(panel(container)).toContain("이미 고른 답 2개");
    press("시간 재고 풀기");
    expect(visible(container)).toEqual(["q-20"]);
    expect(stored()).toMatchObject({ v: 2, answers: { 1: 4, 2: 5 }, current: 20, run: { state: "running" } });
  });
});

describe("시계", () => {
  async function started(): Promise<HTMLElement> {
    const container = await load();
    press("시간 재고 풀기");
    return container;
  }

  test("1초마다 줄고, 닫았다 열어도 벽시계대로다", async () => {
    let container = await started();
    seconds(3);
    expect(clock(container)).toBe("남은 시간 99:57");
    at(30);
    container = await reopen();
    expect(clock(container)).toBe("남은 시간 70:00");
  });

  test("숨었다 돌아온 탭은 째깍을 기다리지 않고 맞는 값이 된다", async () => {
    const container = await started();
    at(45);
    expect(clock(container)).toBe("남은 시간 100:00");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(clock(container)).toBe("남은 시간 55:00");
  });

  test("뒤로 가기 캐시에서 나오면 남은 시간을 다시 셈하고, 다른 탭의 제출을 받는다", async () => {
    const container = await started();
    at(45);
    pageshow(true);
    expect(clock(container)).toBe("남은 시간 55:00");
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ ...stored(), run: { state: "submitted", at: START, elapsed: 90_000, late: false } }),
    );
    pageshow(true);
    expect(panel(container)).toContain("걸린 시간 1분 30초");
    expect(visible(container)).toEqual([]);
  });

  test("멈추면 문항이 가려지고 시간이 서며, 다음 날 열어도 거기서부터 간다", async () => {
    let container = await started();
    at(30);
    press("멈추기");
    expect(visible(container)).toEqual([]);
    expect(panel(container)).toContain("남은 시간 70:00");
    expect(document.activeElement?.textContent).toBe("멈췄습니다");
    at(24 * 60);
    container = await reopen();
    expect(panel(container)).toContain("남은 시간 70:00");
    press("계속");
    expect(visible(container)).toEqual(["q-1"]);
    seconds(60);
    expect(clock(container)).toBe("남은 시간 69:00");
  });

  test("저장이 막힌 브라우저에서 멈추면, 닫아도 그대로라고 말하지 않는다", async () => {
    const promise = "화면을 닫아도 남은 시간과 고른 답이 그대로입니다.";
    const container = await started();
    press("멈추기");
    expect(panel(container)).toContain(promise);
    press("계속");
    cleanup();
    const blocked = vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("막음", "SecurityError");
    });
    try {
      const again = await load();
      press("시간 재고 풀기");
      press("멈추기");
      expect(panel(again)).toContain("남은 시간 100:00");
      expect(panel(again)).not.toContain(promise);
    } finally {
      blocked.mockRestore();
    }
  });

  test("초마다 읽히지 않고, 10분·5분·끝에 한 번씩 알린다. 다시 열면 지난 알림을 되풀이하지 않는다", async () => {
    let container = await started();
    const said: string[] = [];
    const watch = (minutes: number) => {
      at(minutes);
      seconds(1);
      const text = status(container) ?? "";
      if (text !== "" && text !== said.at(-1)) said.push(text);
    };
    expect(container.querySelector("[data-clock]")?.closest("[aria-live], [role=status], [role=timer]")).toBeNull();
    for (const minutes of [1, 89, 90, 92, 94, 95, 97, 99, 100]) watch(minutes);
    expect(said).toEqual(["남은 시간이 10분 이하입니다.", "남은 시간이 5분 이하입니다.", "시험 시간이 끝났습니다."]);
    at(92);
    container = await reopen();
    expect(status(container)).toBe("");
  });

  test("시계를 숨겨도 시간은 가고, 다시 보인다", async () => {
    const container = await started();
    press("시계 숨기기");
    expect(clock(container)).toBeNull();
    seconds(60);
    press("시계 보이기");
    expect(clock(container)).toBe("남은 시간 99:00");
  });

  test("시간이 끝나면 창이 뜨고, 계속 풀기를 고르면 답이 그대로이며 다시 뜨지 않는다", async () => {
    let container = await started();
    pick(container, 1, 4);
    at(24 * 60);
    seconds(1);
    expect(dialog()?.textContent).toContain("시험 시간이 끝났습니다");
    expect(stored().run.state).toBe("running");
    container = await reopen();
    expect(dialog()?.textContent).toContain("답한 문항 1개, 답하지 않은 문항 79개");
    press("시간 없이 계속 풀기");
    for (const again of [false, true]) {
      if (again) container = await reopen();
      seconds(5);
      expect(dialog()).toBeNull();
      expect(screen.getByText("시험 시간이 끝나 시간 없이 푸는 중")).toBeDefined();
      expect(stored().answers).toEqual({ 1: 4 });
    }
    pick(container, 2, 1);
    press("제출");
    press("제출하기");
    expect(panel(container)).toContain("걸린 시간 100분. 시험 시간이 끝난 뒤에 제출해");
  });

  test("끝났다는 창에서 바로 제출할 수 있다", async () => {
    const container = await started();
    at(24 * 60);
    seconds(1);
    press("제출하기");
    expect(stored().run).toEqual({
      state: "submitted",
      at: START + 24 * 60 * MINUTE + 1000,
      elapsed: 100 * MINUTE,
      late: true,
    });
    expect(panel(container)).toContain("걸린 시간 100분");
  });
});

describe("제출", () => {
  test("확인 창에 답한 수와 답하지 않은 번호가 있고, 돌아가기는 아무것도 바꾸지 않는다", async () => {
    const container = await load();
    press("시간 재고 풀기");
    for (const number of [1, 2, 4]) pick(container, number, 5);
    const before = window.localStorage.getItem(KEY);
    press("제출");
    const open = within(dialog() as HTMLElement);
    expect(open.getByText("답한 문항 3개, 답하지 않은 문항 77개")).toBeDefined();
    const numbers = within(open.getByRole("region", { name: "답하지 않은 문항" })).getAllByRole("button");
    expect(numbers.slice(0, 3).map(({ textContent }) => textContent)).toEqual(["3번", "5번", "6번"]);
    expect(numbers).toHaveLength(77);
    press("돌아가기");
    expect(dialog()).toBeNull();
    expect(window.localStorage.getItem(KEY)).toBe(before);
    press("제출");
    press("80번");
    expect(dialog()).toBeNull();
    expect(visible(container)).toEqual(["q-80"]);
    expect(stored().run.state).toBe("running");
  });

  test("제출하면 답을 고칠 수 없고, 다시 열어도 결과 화면이다. 다시 풀기는 확인을 받고 시작 화면으로 간다", async () => {
    let container = await load();
    press("시간 재고 풀기");
    pick(container, 1, 4);
    vi.setSystemTime(START + 40 * MINUTE + 5000);
    press("제출");
    press("제출하기");
    pick(container, 1, 2);
    expect(stored()).toMatchObject({ answers: { 1: 4 }, run: { state: "submitted", elapsed: 40 * MINUTE + 5000 } });
    container = await reopen();
    expect(visible(container)).toEqual([]);
    expect(panel(container)).toContain("답한 문항 1개, 답하지 않은 문항 79개걸린 시간 40분 5초");
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/gongin/2016/1-1",
      "/gongin/record",
      "https://www.q-net.or.kr/",
    ]);
    expect(screen.getAllByRole("button").map(({ textContent }) => textContent)).toEqual(["다시 풀기"]);
    press("다시 풀기");
    expect(dialog()?.textContent).toContain("이번 결과는 지난 풀이에 남습니다.");
    expect(dialog()?.textContent).not.toMatch(/되돌릴 수 없|지우/);
    press("돌아가기");
    expect(stored().answers).toEqual({ 1: 4 });
    press("다시 풀기");
    press("시작 화면으로");
    expect(stored()).toBeNull();
    expect(has("시간 재고 풀기")).toBe(true);
  });

  test("다른 탭에서 제출하면 이 탭도 제출된 화면이 된다", async () => {
    const container = await load();
    press("시간 재고 풀기");
    const run = { state: "submitted", at: START, elapsed: 1000, late: false };
    window.localStorage.setItem(KEY, JSON.stringify({ ...stored(), run }));
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: KEY })));
    expect(panel(container)).toContain("채점 결과");
    expect(visible(container)).toEqual([]);
  });
});
