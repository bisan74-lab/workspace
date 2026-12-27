import path from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import CbtPage from "@/app/[exam]/[year]/[session]/cbt/page";
import {
  DIVIDED_SESSIONS,
  EXAM_ID,
  makeInventedRound,
  makeTempRoot,
  pageProps,
  removeDir,
  setExamsDir,
} from "./exams/helpers";

// 푸는 화면의 지난 풀이(W-5a). 회차와 정답은 모두 지어낸 것이다: 정답은 1번부터 ①②③④⑤가 되풀이된다.
// 저장 값의 꼴과 깨진 값은 `cbt/log.test.ts`가 본다.

const COUNTS: Record<string, number> = { "2020/1-1": 80, "2016/2-1": 120 };
const PLACE = "2020/1-1";
const DAY = 86_400_000;
/** 기기의 시간대로 2026년 1월 2일 낮. */
const START = new Date(2026, 0, 2, 12).getTime();
const NOT_KEPT = "이번 결과를 지난 풀이에 남기지 못했습니다.";
const KEEPS = "이번 결과는 지난 풀이에 남습니다.";
const ERASES = "이 교시의 채점 결과, 고른 답, 시간을 모두 지우고 시작 화면으로 갑니다. 지운 것은 되돌릴 수 없습니다.";

let root = "";
let online = true;
let requests = 0;
let key: (place: string) => number[][];

beforeAll(() => {
  root = makeTempRoot("cbt-history");
  makeInventedRound(path.join(root, "2020"), 2020, DIVIDED_SESSIONS);
  makeInventedRound(path.join(root, "2016"), 2016);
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
  window.localStorage.clear();
  // 앞 테스트가 남긴 뒤로 가기 층(W-2c)과 거기서 내려오던 일을 치운다.
  window.history.pushState(null, "");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
  online = true;
  requests = 0;
  key = (place) => Array.from({ length: COUNTS[place] }, (_, i) => [(i % 5) + 1]);
  vi.stubGlobal("fetch", async (url: string) => {
    requests += 1;
    if (!online) throw new TypeError("Failed to fetch");
    return Response.json({ answers: key(/^\/gongin\/(.+)\/answers\.json$/.exec(url)?.[1] ?? "") });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setExamsDir(null);
});

const progressKey = (place = PLACE) => `cbt:gongin-${place.replace("/", "-")}`;
const logKey = (place = PLACE) => `cbt-log:gongin-${place.replace("/", "-")}`;
const log = (place?: string) => JSON.parse(window.localStorage.getItem(logKey(place)) ?? '{"attempts":[]}').attempts;

/** 쪽을 연다. 앞에서 연 것은 그대로 둔다(탭 둘). */
async function openTab(place = PLACE): Promise<HTMLElement> {
  const [year, session] = place.split("/");
  setExamsDir(path.join(root, year));
  const page = await CbtPage(pageProps({ exam: EXAM_ID, year, session }));
  return act(async () => render(page).container);
}
const open = (place?: string) => {
  cleanup();
  return openTab(place);
};

const press = (name: string, container: HTMLElement = document.body) =>
  act(async () => void fireEvent.click(within(container).getByRole("button", { name })));
const pick = (container: HTMLElement, number: number, choice: number) =>
  fireEvent.click(container.querySelector(`input[name="q-${number}"][value="${choice}"]`) as Element);
/** 시작 화면에서 그 답으로 풀고 제출한다. */
async function solve(container: HTMLElement, answers: Record<number, number>, start = "시간 없이 풀기"): Promise<void> {
  await press(start, container);
  for (const [number, choice] of Object.entries(answers)) pick(container, Number(number), choice);
  await press("제출", container);
  await press("제출하기", container);
}
const again = async (container: HTMLElement) => {
  await press("다시 풀기", container);
  await press("시작 화면으로", container);
};
const history = () => screen.queryByRole("region", { name: "지난 풀이" });
const items = () => (history() === null ? [] : within(history() as HTMLElement).getAllByRole("listitem").map((item) => item.textContent));
const panel = (container: HTMLElement) => container.querySelector("[data-panel]")?.textContent ?? "";
const dialog = () => screen.getByRole("dialog").textContent;
/** 다른 탭이 저장을 바꾼 것을 이 창의 모든 화면에 알린다. */
const notify = () =>
  act(async () => {
    for (const changed of [logKey(), progressKey()]) window.dispatchEvent(new StorageEvent("storage", { key: changed }));
  });
/** 지난 풀이를 그 수만큼 저장한다. 하루에 하나이고 마지막이 `START`의 전날이다. */
function seed(count: number): void {
  const attempts = Array.from({ length: count }, (_, i) => ({
    at: START - (count - i) * DAY,
    elapsed: 90_000,
    late: false,
    answers: {},
    result: { correct: [i, 40], voidUnanswered: 0, missed: Array.from({ length: 40 - i }, (_, n) => n + 1) },
  }));
  window.localStorage.setItem(logKey(), JSON.stringify({ v: 1, attempts }));
}
const quota = () => {
  const write = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, name: string, value: string) {
    if (name.startsWith("cbt-log:")) throw new DOMException("가득 참", "QuotaExceededError");
    write.call(this, name, value);
  });
};

describe("쌓기", () => {
  test("제출하면 결과 화면과 같은 값이 하나 적히고, 다시 열어도 하나다. 다시 풀면 둘이고 앞의 것은 그대로다", async () => {
    let container = await open();
    await press("시간 재고 풀기");
    pick(container, 1, 1);
    pick(container, 41, 5);
    vi.setSystemTime(START + 90_000);
    await press("제출");
    expect(requests).toBe(0);
    await press("제출하기");
    expect(panel(container)).toContain("맞은 문항 1/40");
    expect(panel(container)).toContain("걸린 시간 1분 30초");
    const missed = Array.from({ length: 79 }, (_, i) => i + 2);
    const first = { at: START + 90_000, elapsed: 90_000, late: false, answers: { 1: 1, 41: 5 } };
    expect(log()).toEqual([{ ...first, result: { correct: [1, 0], voidUnanswered: 0, missed } }]);
    const before = JSON.stringify(log()[0]);
    for (let i = 0; i < 5; i += 1) container = await open();
    expect(log()).toHaveLength(1);
    expect(history()).toBeNull();

    await again(container);
    expect(items()).toEqual(["2026년 1월 2일지어낸 과목 가 2.5점지어낸 과목 나 0점걸린 시간 1분 30초"]);
    vi.setSystemTime(START + DAY);
    await solve(container, {});
    expect(log()).toHaveLength(2);
    expect(JSON.stringify(log()[0])).toBe(before);
    expect(items()).toHaveLength(1);
  });

  test("전에 제출해 둔 풀이도 열면 적힌다. 정답을 받지 못해도 저장된 점수가 남는다", async () => {
    online = false;
    const run = { state: "submitted", at: START - DAY, elapsed: null, late: false, result: { correct: [1, 0], voidUnanswered: 0 } };
    window.localStorage.setItem(progressKey(), JSON.stringify({ v: 2, answers: { 1: 1 }, current: 1, run }));
    const container = await open();
    expect(panel(container)).not.toContain(NOT_KEPT);
    await again(container);
    expect(items()).toEqual(["2026년 1월 1일지어낸 과목 가 2.5점지어낸 과목 나 풀지 않음시간 없이 풀었습니다."]);
    online = true;
    await solve(container, {});
    expect(log()[0].result.missed).toHaveLength(79);
  });

  test("한 교시뿐인 2차는 과목 셋의 점수로 쌓인다", async () => {
    const container = await open("2016/2-1");
    await solve(container, { 1: 1, 41: 1, 42: 2, 120: 5 });
    await again(container);
    expect(items()).toEqual(["2026년 1월 2일지어낸 과목 다 2.5점지어낸 과목 라 5점지어낸 과목 마 2.5점시간 없이 풀었습니다."]);
  });

  test("채점하지 못한 풀이는 그렇다고 보이고, 다음에 정답을 받은 때 채점된다", async () => {
    online = false;
    const container = await open();
    await solve(container, { 1: 1 });
    expect(log()).toEqual([{ at: START, elapsed: null, late: false, answers: { 1: 1 } }]);
    await again(container);
    expect(items()).toEqual(["2026년 1월 2일채점하지 못함시간 없이 풀었습니다."]);
    online = true;
    vi.setSystemTime(START + DAY);
    await solve(container, {});
    expect(items()).toEqual(["2026년 1월 2일지어낸 과목 가 2.5점지어낸 과목 나 풀지 않음시간 없이 풀었습니다."]);
  });

  test("정답이 저장되지 않는다: 답하지 않은 문항의 정답이 달라도 모든 저장 값이 같다", async () => {
    const values = [];
    for (const shift of [0, 1]) {
      window.localStorage.clear();
      key = (place) => Array.from({ length: COUNTS[place] }, (_, i) => [((i + (i === 0 ? 0 : shift)) % 5) + 1]);
      await solve(await open(), { 1: 1 });
      values.push(JSON.stringify(Object.entries(window.localStorage).sort()));
    }
    expect(values[1]).toBe(values[0]);
    expect(values[0]).toContain("missed");
  });

  test("두 탭에서 차례로 제출하고 다시 풀어도 사라지거나 겹치지 않는다", async () => {
    cleanup();
    const [a, b] = [await openTab(), await openTab()];
    await solve(a, { 1: 1 });
    await notify();
    vi.setSystemTime(START + 1000);
    await again(b);
    await notify();
    await solve(b, { 2: 2 });
    await notify();
    vi.setSystemTime(START + 2000);
    await again(a);
    await notify();
    await solve(a, {});
    await notify();
    expect(log().map(({ at }: { at: number }) => at - START)).toEqual([0, 1000, 2000]);
  });
});

describe("목록", () => {
  test("다섯 개까지는 모두 보이고 몇 번 풀었는지 적지 않는다", async () => {
    seed(5);
    await open();
    expect(items()).toHaveLength(5);
    expect(history()?.textContent).not.toContain("모두");
  });

  test("더 있으면 새것부터 다섯 개와 모두 몇 번 풀었는지가 있고, 결과 화면에서는 지금 보는 풀이를 뺀다", async () => {
    seed(6);
    const container = await open();
    expect(history()?.textContent).toContain("모두 6번 풀었습니다.");
    expect(items().map((text) => /(\d+일).*가 ([\d.]+점)/.exec(text ?? "")?.slice(1).join(" "))).toEqual([
      "1일 12.5점",
      "31일 10점",
      "30일 7.5점",
      "29일 5점",
      "28일 2.5점",
    ]);
    await solve(container, {});
    expect(history()?.textContent).toContain("이번 풀이까지 모두 7번 풀었습니다.");
    expect(items()[0]).toContain("1월 1일");
    expect(items()).toHaveLength(5);
  });

  test("답하지 않은 전항 정답이 있는 풀이에만 점수 아래 짧은 글이 있다. 전에 저장된 풀이도 같다", async () => {
    const missed = Array.from({ length: 80 }, (_, i) => i + 1);
    const attempt = (day: number, result?: object) => ({ at: START - day * DAY, elapsed: null, late: false, answers: {}, result });
    const attempts = [
      attempt(1, { correct: [0, 0], voidUnanswered: 2, missed }),
      attempt(2, { correct: [0, 0], voidUnanswered: 0, missed }),
      attempt(3, { correct: [0, 0], voidUnanswered: 1 }),
      attempt(4),
    ];
    window.localStorage.setItem(logKey(), JSON.stringify({ v: 1, attempts }));
    const container = await open();
    const scores = "지어낸 과목 가 0점지어낸 과목 나 0점";
    const seen = [
      `2026년 1월 1일${scores}전항 정답 2개에 답하지 않아 틀린 것으로 셈함시간 없이 풀었습니다.`,
      `2025년 12월 31일${scores}시간 없이 풀었습니다.`,
      `2025년 12월 30일${scores}전항 정답 1개에 답하지 않아 틀린 것으로 셈함시간 없이 풀었습니다.`,
      "2025년 12월 29일채점하지 못함시간 없이 풀었습니다.",
    ];
    expect(items()).toEqual(seen);
    online = false;
    await solve(container, {});
    expect(items()).toEqual(seen);
  });

  test("지난 풀이가 없으면 제목도 없다", async () => {
    const container = await open();
    expect(container.textContent).not.toContain("지난 풀이");
  });
});

describe("다시 풀기의 말", () => {
  test("적혔으면 남는다고 말하고 되돌릴 수 없다고 하지 않는다", async () => {
    const container = await open();
    await solve(container, { 1: 1 });
    expect(panel(container)).not.toContain(NOT_KEPT);
    await press("다시 풀기");
    expect(dialog()).toContain(KEEPS);
    expect(dialog()).not.toMatch(/되돌릴 수 없|지우/);
  });

  const block = () =>
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("막음", "SecurityError");
    });
  const unknown = () => window.localStorage.setItem(logKey(), '{"v":2,"attempts":[]}');

  test.each<[string, () => unknown]>([
    ["저장이 막힘", block],
    ["이력을 쓸 자리가 없음", quota],
    ["모르는 판", unknown],
  ])("%s: 채점 결과는 보이고, 남기지 못했다고 알리고, 지워진다고 말한다", async (_, prepare) => {
    prepare();
    const container = await open();
    await solve(container, { 1: 1 });
    expect(panel(container)).toContain("맞은 문항 1/40");
    expect(panel(container)).toContain(NOT_KEPT);
    await press("다시 풀기");
    expect(dialog()).toContain(ERASES);
    await press("모두 지우기");
    expect(history()).toBeNull();
    if (prepare === unknown) expect(window.localStorage.getItem(logKey())).toBe('{"v":2,"attempts":[]}');
  });

  test("풀이는 적었는데 점수를 적지 못했으면 풀이는 남고 점수는 다음에 채점된다고 말한다. 그 말대로 된다", async () => {
    online = false;
    const container = await open();
    await solve(container, { 1: 1 });
    expect(panel(container)).not.toContain(NOT_KEPT);
    quota();
    online = true;
    await press("다시 채점");
    expect(panel(container)).toContain("맞은 문항 1/40");
    expect(panel(container)).toContain("이번 풀이는 지난 풀이에 남았지만 점수는 적지 못했습니다. 점수는 다음에 이 교시를 채점할 때 함께 채점됩니다.");
    expect(panel(container)).not.toMatch(/지워집니다|남기지 못했/);
    await press("다시 풀기");
    expect(dialog()).toContain("이번 풀이는 지난 풀이에 남고, 점수는 다음에 이 교시를 채점할 때 함께 채점됩니다.");
    expect(dialog()).not.toMatch(/되돌릴 수 없|지우/);
    await press("시작 화면으로");
    expect(items()).toEqual(["2026년 1월 2일채점하지 못함시간 없이 풀었습니다."]);
    vi.mocked(Storage.prototype.setItem).mockRestore();
    vi.setSystemTime(START + DAY);
    await solve(container, {});
    expect(items()).toEqual(["2026년 1월 2일지어낸 과목 가 2.5점지어낸 과목 나 풀지 않음시간 없이 풀었습니다."]);
  });

  /** 진행 중인 풀이의 저장만 막는다. */
  const blockProgress = () => {
    const write = Storage.prototype.setItem;
    return vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, name: string, value: string) {
      if (name.startsWith("cbt:")) throw new DOMException("가득 참", "QuotaExceededError");
      write.call(this, name, value);
    });
  };

  test("제출하는 순간 진행 값만 저장하지 못하면, 새로 고친 뒤 같은 답을 다시 제출하게 되지 않는다", async () => {
    let container = await open();
    await press("시간 없이 풀기");
    pick(container, 1, 1);
    const blocked = blockProgress();
    await press("제출");
    await press("제출하기");
    expect(panel(container)).toContain("맞은 문항 1/40");
    expect(container.textContent).toContain("이번 결과는 지난 풀이에 남아 있습니다.");
    blocked.mockRestore();
    container = await open();
    expect(screen.getByRole("button", { name: "시간 없이 풀기" })).toBeTruthy();
    expect(container.querySelector("input:checked")).toBeNull();
    expect(log()).toHaveLength(1);
    expect(items()).toEqual(["2026년 1월 2일지어낸 과목 가 2.5점지어낸 과목 나 풀지 않음시간 없이 풀었습니다."]);
  });

  test("진행 값도 이력도 저장하지 못하면 제출하기 전의 답이 남는다", async () => {
    const container = await open();
    await press("시간 없이 풀기");
    pick(container, 1, 1);
    const before = window.localStorage.getItem(progressKey());
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("가득 참", "QuotaExceededError");
    });
    await press("제출");
    await press("제출하기");
    expect(panel(container)).toContain(NOT_KEPT);
    expect(window.localStorage.getItem(progressKey())).toBe(before);
  });

  test("풀이의 저장만 막히고 이력에는 적혔으면, 결과가 사라진다고 말하지 않는다", async () => {
    const container = await open();
    const write = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, name: string, value: string) {
      if (name.startsWith("cbt:")) throw new DOMException("가득 참", "QuotaExceededError");
      write.call(this, name, value);
    });
    await press("시간 없이 풀기");
    expect(container.textContent).toContain("이 화면을 닫으면 고른 답이 사라집니다.");
    await press("제출");
    await press("제출하기");
    expect(container.textContent).not.toContain("사라집니다");
    expect(container.textContent).toContain("이번 결과는 지난 풀이에 남아 있습니다.");
  });
});
