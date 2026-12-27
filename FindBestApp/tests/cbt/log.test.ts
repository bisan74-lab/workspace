import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { AnswerKey } from "@/lib/cbt/grade";
import { type Attempt, createLogStore, parseLog } from "@/lib/cbt/log";

// 지난 풀이의 저장(W-5a 수용 기준 1·4~8). 화면 없이 본다. 과목과 정답은 지어낸 것이다: 네 문항, 과목 둘.
// 탭 둘은 같은 `localStorage`를 쓰는 저장소 둘로 본다.

const KEY = "cbt-log:made-2026-1-1";
const LIMIT = 60_000;
const SUBJECTS = [
  { name: "가", from: 1, to: 2 },
  { name: "나", from: 3, to: 4 },
];
const ANSWERS: AnswerKey = [[1], [2, 4], [3], [1, 2, 3, 4, 5]];

const open = (key = KEY) => createLogStore(key, SUBJECTS, LIMIT);
const text = (key = KEY) => window.localStorage.getItem(key);
const entries = () => JSON.parse(text() ?? "null").attempts;
const attempt = (at: number, answers: Attempt["answers"] = {}): Attempt => ({ at, elapsed: 1000, late: false, answers });
const put = (...attempts: unknown[]) => window.localStorage.setItem(KEY, JSON.stringify({ v: 1, attempts }));
const times = (store = open()) => store.getSnapshot().map(({ at }) => at);

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("쌓기", () => {
  test("채점한 풀이의 꼴. 틀린 문항과 답하지 않은 문항의 번호가 함께 있다", () => {
    open().record(attempt(1, { 1: 1, 2: 4, 3: 5 }), ANSWERS);
    expect(JSON.parse(text() ?? "")).toEqual({
      v: 1,
      attempts: [
        {
          at: 1,
          elapsed: 1000,
          late: false,
          answers: { 1: 1, 2: 4, 3: 5 },
          result: { correct: [2, 0], voidUnanswered: 1, missed: [3, 4] },
        },
      ],
    });
  });

  test("한 과목만 푼 풀이도 꼴이 같다. 풀지 않은 과목의 번호는 들어 있고, 그 과목의 전항 정답은 세지 않는다", () => {
    open().record(attempt(1, { 1: 1 }), ANSWERS);
    expect(entries()[0]).toEqual({ ...attempt(1, { 1: 1 }), result: { correct: [1, 0], voidUnanswered: 0, missed: [2, 3, 4] } });
  });

  test("같은 풀이를 여러 번 적어도 하나이고, 바뀌는 것이 없으면 쓰지 않는다", () => {
    const own = attempt(1, { 1: 1 });
    open().record(own, null);
    expect(entries()).toEqual([own]);
    open().record(own, ANSWERS);
    const before = text();
    const write = vi.spyOn(Storage.prototype, "setItem");
    for (const key of [null, ANSWERS, null]) open().record(own, key);
    expect(write).not.toHaveBeenCalled();
    expect(text()).toBe(before);
    expect(entries()).toHaveLength(1);
  });

  test("뒤의 풀이를 적어도 채점한 앞의 것은 바이트까지 그대로다. 읽을 때는 새것부터다", () => {
    open().record(attempt(1, { 1: 1 }), ANSWERS);
    const before = JSON.stringify(entries()[0]);
    open().record(attempt(2, { 1: 5 }), [[5], [5], [5], [5]]);
    expect(JSON.stringify(entries()[0])).toBe(before);
    expect(times()).toEqual([2, 1]);
  });

  test("채점하지 못한 앞의 풀이는 다음에 정답을 받은 때 채점된다", () => {
    open().record(attempt(1, { 1: 1 }), null);
    expect(open().getSnapshot()[0]).not.toHaveProperty("result");
    open().record(attempt(2), null);
    expect(entries()[0]).not.toHaveProperty("result");
    open().record(attempt(2), ANSWERS);
    expect(open().getSnapshot().map(({ result }) => result?.correct)).toEqual([[0, 0], [1, 0]]);
  });

  test("점수만 아는 풀이는 점수를 적고, 번호는 정답을 받은 때 채운다", () => {
    const own = { ...attempt(1, { 1: 1, 3: 1 }), result: { correct: [1, 0], voidUnanswered: 1 } };
    open().record(attempt(1, { 1: 1, 3: 1 }), null);
    open().record(own, null);
    expect(entries()).toEqual([own]);
    open().record(attempt(2), ANSWERS);
    expect(entries()[0].result).toEqual({ correct: [1, 0], voidUnanswered: 1, missed: [2, 3, 4] });
  });

  test("정답이 저장되지 않는다: 맞지 않은 문항의 정답이 달라도 저장 값이 같다", () => {
    const own = attempt(1, { 1: 1, 2: 5 });
    open().record(own, [[1], [2, 4], [3], [2]]);
    const before = text();
    window.localStorage.clear();
    open().record(own, [[1], [3], [1, 5], [4]]);
    expect(text()).toBe(before);
  });
});

describe("탭 둘", () => {
  test("번갈아 적어도 사라지거나 겹치지 않고, 다른 교시의 이력은 그대로다", () => {
    const other = "cbt-log:made-2026-2-1";
    open(other).record(attempt(9), ANSWERS);
    const before = text(other);
    const [a, b] = [open(), open()];
    expect([times(a), times(b)]).toEqual([[], []]);
    a.record(attempt(1), ANSWERS);
    b.record(attempt(2), ANSWERS);
    b.record(attempt(1), ANSWERS);
    a.record(attempt(3), ANSWERS);
    expect(entries().map(({ at }: Attempt) => at)).toEqual([1, 2, 3]);
    expect([times(a), times(b)]).toEqual([[3, 2, 1], [3, 2, 1]]);
    expect(text(other)).toBe(before);
  });

  test("적은 것, 다른 탭이 적은 것, 뒤로 가기 캐시에서 나온 것을 알린다", () => {
    const store = open();
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    store.record(attempt(1), null);
    expect(listener).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    window.dispatchEvent(new Event("pageshow"));
    expect(listener).toHaveBeenCalledTimes(3);
    stop();
    window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    expect(listener).toHaveBeenCalledTimes(3);
  });

  test("바뀌지 않으면 같은 값을 돌려준다(새 값이면 React가 끝없이 다시 그린다)", () => {
    const store = open();
    expect(store.getSnapshot()).toBe(store.getSnapshot());
    store.record(attempt(1), ANSWERS);
    expect(store.getSnapshot()).toBe(store.getSnapshot());
    expect(store.getServerSnapshot()).toBe(open().getServerSnapshot());
  });
});

describe("적지 못하는 때", () => {
  const blocked = () => {
    throw new DOMException("막음", "SecurityError");
  };

  test("저장소를 읽는 것만으로 던져도, 쓰기만 던져도 넘어지지 않고 적히지 않은 것으로 보인다", () => {
    open().record(attempt(1), ANSWERS);
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    const store = open();
    store.record(attempt(2), ANSWERS);
    expect(times(store)).toEqual([1]);
    write.mockRestore();
    vi.spyOn(window, "localStorage", "get").mockImplementation(blocked);
    store.record(attempt(2), ANSWERS);
    expect(times(store)).toEqual([]);
  });

  test.each(['{"v":2,"attempts":[{"at":1}]}', '{"v":"1","attempts":[]}'])("모르는 판은 읽지도 덮어쓰지도 않는다: %s", (value) => {
    window.localStorage.setItem(KEY, value);
    const store = open();
    store.record(attempt(1), ANSWERS);
    expect(text()).toBe(value);
    expect(times(store)).toEqual([]);
  });
});

describe("깨진 값", () => {
  test.each(["", "{", "null", "3", "[]", "{}", '{"v":1}', '{"v":1,"attempts":{}}'])("빈 이력으로 읽고 새로 쌓는다: %s", (value) => {
    window.localStorage.setItem(KEY, value);
    expect(times()).toEqual([]);
    open().record(attempt(1), ANSWERS);
    expect(times()).toEqual([1]);
  });

  test.each<[string, unknown]>([
    ["없는 번호", { ...attempt(2), answers: { 5: 1 } }],
    ["1~5가 아닌 답", { ...attempt(2), answers: { 1: 6 } }],
    ["숫자가 아닌 때", { ...attempt(2), at: "2" }],
    ["날짜로 적을 수 없는 때", attempt(8.64e15 + 1)],
    ["시험 시간보다 긴 시간", { ...attempt(2), elapsed: LIMIT + 1 }],
    ["늦었는지가 없음", { at: 2, elapsed: 1, answers: {} }],
    ["답이 없음", { at: 2, elapsed: 1, late: false }],
    ["객체가 아님", null],
  ])("어긋난 풀이만 빼고 보이고, 저장에서는 지우지 않는다: %s", (_, broken) => {
    put(attempt(1), broken, attempt(3));
    expect(times()).toEqual([3, 1]);
    open().record(attempt(4), ANSWERS);
    expect(times()).toEqual([4, 3, 1]);
    expect(entries()[1]).toEqual(broken);
  });

  test("같은 때의 풀이가 둘 적혀 있으면 앞의 것만 보인다", () => {
    put(attempt(1, { 1: 2 }), attempt(1));
    expect(open().getSnapshot()).toEqual([attempt(1, { 1: 2 })]);
  });

  test.each([
    ["글자", "50점"],
    ["과목 수가 다름", { correct: [1], voidUnanswered: 0 }],
    ["맞은 수가 문항 수보다 큼", { correct: [3, 0], voidUnanswered: 0 }],
    ["전항 정답의 수가 없음", { correct: [1, 0] }],
    ["번호의 수가 맞은 수와 어긋남", { correct: [1, 0], voidUnanswered: 0, missed: [2, 3] }],
    ["없는 번호가 섞임", { correct: [1, 0], voidUnanswered: 0, missed: [2, 3, 4, 5] }],
    ["번호가 글자", { correct: [1, 0], voidUnanswered: 0, missed: ["2", 3, 4] }],
  ])("채점 결과만 어긋나면 채점하지 못한 것으로 읽고, 정답을 받으면 고친다: %s", (_, result) => {
    put({ ...attempt(1, { 1: 1, 3: 1 }), result });
    expect(parseLog(text(), SUBJECTS, LIMIT)).toEqual([attempt(1, { 1: 1, 3: 1 })]);
    open().record(attempt(2), ANSWERS);
    expect(open().getSnapshot()[1].result).toEqual({ correct: [1, 0], voidUnanswered: 1, missed: [2, 3, 4] });
  });
});
