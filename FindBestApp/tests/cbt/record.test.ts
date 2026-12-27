import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { type AttemptResult, parseTotals } from "@/lib/cbt/log";
import { placeOf } from "@/lib/cbt/progress";
import { createRecordStore, notedNumbers, readRecord, readSession, type RecordSession, subjectRates } from "@/lib/cbt/record";

// 기록 쪽의 셈과 저장(W-5b, W-14). 화면 없이 본다. 종목과 과목은 지어낸 것이다: 교시마다 과목 둘, 과목마다 두 문항.

const EXAM = "made";
const PLACE = { year: 2026, stage: 1, period: 1 };
const session = (year: number, groups: [number, number], open = true): RecordSession => ({
  ...PLACE,
  year,
  title: `${year}년`,
  minutes: 1,
  subjects: [
    { name: "가", from: 1, to: 2, group: groups[0] },
    { name: "나", from: 3, to: 4, group: groups[1] },
  ],
  sessionPath: open ? "/읽기" : null,
  cbtPath: open ? "/풀기" : null,
});
const attempt = (at: number, result?: AttemptResult) => ({ at, elapsed: 1000, late: false, answers: {}, ...(result && { result }) });
const graded = (at: number, correct: number[], missed?: number[]) => attempt(at, { correct, voidUnanswered: 0, ...(missed && { missed }) });
const log = (...attempts: unknown[]) => JSON.stringify({ v: 1, attempts });
const LOG = "cbt-log:made-2026-1-1";
const NOTE = "cbt-note:made-2026-1-1";
const get = (key: string) => window.localStorage.getItem(key);
const put = (values: Record<string, string>) => Object.entries(values).forEach(([key, value]) => window.localStorage.setItem(key, value));

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

/** 그 답으로 채점한 풀이. 정답은 모두 ①이다. */
const solved = (at: number, answers: Record<number, number>) => {
  const missed = [1, 2, 3, 4].filter((number) => answers[number] !== 1);
  const correct = [[1, 2], [3, 4]].map((own) => own.filter((number) => !missed.includes(number)).length);
  return { ...graded(at, correct, missed), answers };
};

describe("정답률", () => {
  const rates = (texts: Record<string, string>, sessions: RecordSession[], count = 3) =>
    subjectRates(count, readRecord(texts, EXAM, sessions).sessions);

  test("과목마다, 그 과목을 푼 채점된 마지막 풀이만 셈한다", () => {
    const both = solved(1, { 1: 1, 2: 1, 3: 1, 4: 1 });
    const counts = (...attempts: object[]) =>
      rates({ [LOG]: log(...attempts) }, [session(2026, [0, 1])], 2).map(({ correct, count, tried }) => [correct, count, tried]);
    expect(counts(both, solved(2, { 3: 1 }))).toEqual([[2, 2, true], [1, 2, true]]);
    expect(counts(both, solved(2, { 3: 1 }), solved(3, { 1: 2 }))).toEqual([[0, 2, true], [1, 2, true]]);
    expect(counts(solved(2, { 3: 1 }))).toEqual([[0, 0, false], [1, 2, true]]);
    // 답이 하나도 없는 풀이는 모든 과목을 푼 것이다.
    expect(counts(both, solved(2, {}))).toEqual([[0, 2, true], [0, 2, true]]);
    // 채점하지 못한 풀이에서는 답한 과목만 푼 것이다.
    expect(counts({ ...attempt(1), answers: { 4: 1 } })).toEqual([[0, 0, false], [0, 0, true]]);
  });

  test("채점된 마지막 풀이만 셈한다. 그 뒤에 채점하지 못한 풀이는 건너뛴다", () => {
    const texts = { [LOG]: log(graded(1, [2, 2]), graded(2, [1, 0]), attempt(3)) };
    expect(rates(texts, [session(2026, [0, 1])])).toEqual([
      { correct: 1, count: 2, tried: true, lowest: false },
      { correct: 0, count: 2, tried: true, lowest: true },
      { correct: 0, count: 0, tried: false, lowest: false },
    ]);
  });

  test("여러 회차의 같은 과목을 묶음으로 더한다. 순서가 반대인 해도 그렇다", () => {
    const texts = { [LOG]: log(graded(1, [2, 0])), "cbt-log:made-2016-1-1": log(graded(1, [1, 2])) };
    const found = rates(texts, [session(2026, [0, 1]), session(2016, [1, 0])], 2);
    expect(found.map(({ correct, count }) => [correct, count])).toEqual([[4, 4], [1, 4]]);
  });

  test("가장 낮은 것이 둘이거나 채점된 과목이 하나면 아무것도 가리키지 않는다", () => {
    const lowest = (...args: Parameters<typeof rates>) => rates(...args).map((rate) => rate.lowest);
    expect(lowest({ [LOG]: log(graded(1, [1, 1])) }, [session(2026, [0, 1])])).toEqual([false, false, false]);
    expect(lowest({ [LOG]: log(graded(1, [1, 1])) }, [session(2026, [0, 0])])).toEqual([false, false, false]);
    expect(lowest({ [LOG]: log(graded(1, [1, 0])) }, [session(2026, [2, 1])])).toEqual([false, true, false]);
  });

  test("채점하지 못한 풀이만 있으면 셈할 것은 없고 풀었다는 것만 안다", () => {
    expect(rates({ [LOG]: log(attempt(1)) }, [session(2026, [0, 1])])[0]).toEqual({ correct: 0, count: 0, tried: true, lowest: false });
  });
});

describe("한 교시만 읽기(문항 쪽)", () => {
  test("기록 쪽과 같은 셈이고, 노트에 남은 번호는 과목을 넘어 커지는 순서이며 뺀 것이 없다", () => {
    const texts = {
      [LOG]: log(solved(1, { 1: 2, 3: 2, 4: 1 }), solved(2, { 3: 1, 4: 2 })),
      [NOTE]: JSON.stringify({ v: 2, marks: [{ at: 1, removed: [2] }, { at: 9, removed: [4] }] }),
    };
    const own = readSession(texts, { ...session(2026, [0, 1]), examId: EXAM });
    expect(own.subjects).toEqual(readRecord(texts, EXAM, [session(2026, [0, 1])]).sessions[0].subjects);
    expect(notedNumbers(own.subjects)).toEqual([1, 4]);
    expect(notedNumbers([...own.subjects].reverse())).toEqual([1, 4]);
    expect(notedNumbers(readSession({ [LOG]: log(graded(1, [1, 1])) }, { ...session(2026, [0, 1]), examId: EXAM }).subjects)).toEqual([]);
  });
});

describe("목록에 없는 교시", () => {
  test("때와 맞은 수의 합만 읽는다. 다른 종목과 깨진 값은 들지 않는다", () => {
    const texts = {
      "cbt-log:made-1999-2-1": log(graded(1, [3, 4, 5]), attempt(2), { at: "3" }),
      "cbt-log:made-2001-1-1": log(graded(1, [1])),
      "cbt-log:made-2000-1-1": "{",
      "cbt-log:other-1999-1-1": log(graded(1, [1])),
      [LOG]: log(graded(1, [1, 1])),
    };
    const found = readRecord(texts, EXAM, [session(2026, [0, 1])]);
    expect(found.unlisted).toEqual([
      { year: 2001, stage: 1, period: 1, attempts: [{ at: 1, correct: 1, voidUnanswered: 0 }] },
      { year: 1999, stage: 2, period: 1, attempts: [{ at: 2, correct: null, voidUnanswered: 0 }, { at: 1, correct: 12, voidUnanswered: 0 }] },
    ]);
    expect(found.sessions).toHaveLength(1);
  });

  test("답하지 않은 전항 정답의 수를 읽는다. 채점하지 못했거나 읽을 수 없으면 0이다", () => {
    const results = [
      { correct: [3], voidUnanswered: 2 },
      { correct: [3] },
      { correct: [3], voidUnanswered: "2" },
      { correct: [3], voidUnanswered: -1 },
      { voidUnanswered: 2 },
      undefined,
    ];
    const text = JSON.stringify({ v: 1, attempts: results.map((result, i) => ({ at: 9 - i, result })) });
    expect(parseTotals(text).map(({ voidUnanswered }) => voidUnanswered)).toEqual([2, 0, 0, 0, 0, 0]);
  });

  test.each([null, "", "3", '{"v":2,"attempts":[{"at":1}]}', '{"v":1,"attempts":3}'])("읽을 수 없는 값은 비어 있다: %s", (text) => {
    expect(parseTotals(text)).toEqual([]);
  });

  test("열쇠에서 교시의 자리를 꺼낸다. 이름이 비슷한 종목과 섞이지 않는다", () => {
    expect(placeOf("log", EXAM, LOG)).toEqual(PLACE);
    for (const key of ["cbt:made-2026-1-1", "cbt-log:made-x-2026-1-1", "cbt-log:made-2026-1", "cbt-log:made-02026-1-1", "cbt-log:made-2026-1-1-2", "cbt-log:made-2026-2026-1-1"]) {
      expect([key, placeOf("log", EXAM, key)]).toEqual([key, null]);
    }
  });
});

describe("뺀 표시", () => {
  const SESSIONS = [session(2026, [0, 1])];
  const removed = () =>
    readRecord(JSON.parse(createRecordStore(EXAM).getSnapshot()), EXAM, SESSIONS).sessions[0]?.subjects.flatMap((own) => own.removed);
  const add = (number: number) => (before: readonly number[]) => [...before, number];

  test("뺀 것이 남고, 되돌릴 수 있고, 이력의 저장 값은 그대로다", () => {
    put({ [LOG]: log(graded(5, [1, 0], [2, 3, 4])) });
    const before = get(LOG);
    const store = createRecordStore(EXAM);
    expect(store.editNote(PLACE, 5, add(3))).toBe(true);
    expect(store.editNote(PLACE, 5, add(2))).toBe(true);
    expect(removed()).toEqual([2, 3]);
    store.editNote(PLACE, 5, (numbers) => numbers.filter((number) => number !== 3));
    expect(removed()).toEqual([2]);
    expect(get(LOG)).toBe(before);
  });

  test("다음 풀이에서 또 틀리면 다시 나온다. 채점하기 전에는 앞의 것이 그대로다", () => {
    put({ [LOG]: log(graded(5, [1, 0], [2, 3, 4])) });
    createRecordStore(EXAM).editNote(PLACE, 5, add(3));
    put({ [LOG]: log(graded(5, [1, 0], [2, 3, 4]), attempt(6)) });
    expect(removed()).toEqual([3]);
    put({ [LOG]: log(graded(5, [1, 0], [2, 3, 4]), graded(6, [2, 0], [3, 4])) });
    expect(removed()).toEqual([]);
    createRecordStore(EXAM).editNote(PLACE, 6, add(4));
    expect(removed()).toEqual([4]);
  });

  test("다른 탭에서 뺀 것을 지우지 않는다", () => {
    put({ [LOG]: log(graded(5, [0, 0], [1, 2, 3, 4])) });
    const [a, b] = [createRecordStore(EXAM), createRecordStore(EXAM)];
    a.editNote(PLACE, 5, add(1));
    b.editNote(PLACE, 5, add(2));
    a.editNote(PLACE, 5, add(3));
    expect(removed()).toEqual([1, 2, 3]);
  });

  test.each([
    "{",
    "3",
    '{"v":1,"at":5}',
    '{"v":1,"at":"5","removed":[2]}',
    '{"v":1,"at":5,"removed":["2",9]}',
    '{"v":2}',
    '{"v":2,"marks":{"at":5}}',
    '{"v":2,"marks":[null,3,{"at":5},{"at":5,"removed":["2",9]},{"at":"5","removed":[2]}]}',
  ])("깨진 값은 뺀 것이 없는 것으로 읽는다: %s", (value) => {
    put({ [LOG]: log(graded(5, [1, 0], [2, 3, 4])), [NOTE]: value });
    expect(removed()).toEqual([]);
    expect(createRecordStore(EXAM).editNote(PLACE, 5, () => [3])).toBe(true);
    expect(removed()).toEqual([3]);
  });

  test("앞 판(`v: 1`)은 표시 하나로 읽고, 다음에 쓸 때 그것까지 새 판으로 적는다", () => {
    put({ [LOG]: log(graded(5, [1, 0], [2, 3, 4])), [NOTE]: '{"v":1,"at":5,"removed":[2]}' });
    expect(removed()).toEqual([2]);
    createRecordStore(EXAM).editNote(PLACE, 5, add(4));
    expect(removed()).toEqual([2, 4]);
    createRecordStore(EXAM).editNote(PLACE, 6, add(3));
    expect(JSON.parse(get(NOTE) ?? "")).toEqual({ v: 2, marks: [{ at: 5, removed: [2, 4] }, { at: 6, removed: [3] }] });
  });

  test("과목마다 기준이 되는 풀이의 표시만 듣는다. 한 과목을 다시 풀면 그 과목의 것만 풀린다", () => {
    const both = solved(5, { 1: 2, 3: 2 });
    put({ [LOG]: log(both) });
    const store = createRecordStore(EXAM);
    store.editNote(PLACE, 5, () => [1, 3]);
    expect(removed()).toEqual([1, 3]);
    put({ [LOG]: log(both, solved(6, { 3: 2 })) });
    expect(removed()).toEqual([1]);
    store.editNote(PLACE, 6, add(4));
    expect(removed()).toEqual([1, 4]);
  });

  test("바뀌는 것이 없으면 쓰지 않는다", () => {
    put({ [NOTE]: '{"v":1,"at":6,"removed":[3]}' });
    expect(createRecordStore(EXAM).editNote(PLACE, 5, () => [])).toBe(true);
    expect(get(NOTE)).toBe('{"v":1,"at":6,"removed":[3]}');
  });

  test("다른 풀이의 표시를 지우지 않는다. 읽지 못하는 표시도 그대로 둔다", () => {
    put({ [LOG]: log(graded(5, [1, 0], [2, 3, 4]), graded(6, [1, 0], [2, 3, 4])), [NOTE]: '{"v":2,"marks":[{"at":"x"}]}' });
    const store = createRecordStore(EXAM);
    const marks = () => JSON.parse(get(NOTE) ?? "").marks;
    expect(store.editNote(PLACE, 6, add(3))).toBe(true);
    expect(store.editNote(PLACE, 5, add(2))).toBe(true);
    expect(marks()).toEqual([{ at: "x" }, { at: 6, removed: [3] }, { at: 5, removed: [2] }]);
    expect(store.editNote(PLACE, 5, () => [])).toBe(true);
    expect(marks()).toEqual([{ at: "x" }, { at: 6, removed: [3] }, { at: 5, removed: [] }]);
    expect(removed()).toEqual([3]);
  });

  test("모르는 판은 읽지도 덮지도 않고, 쓰지 못하면 false다", () => {
    const unknown = '{"v":3,"marks":[{"at":5,"removed":[2]}]}';
    put({ [LOG]: log(graded(5, [1, 0], [2, 3, 4])), [NOTE]: unknown });
    expect(removed()).toEqual([]);
    expect(createRecordStore(EXAM).editNote(PLACE, 5, add(2))).toBe(false);
    expect(get(NOTE)).toBe(unknown);
    window.localStorage.removeItem(NOTE);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("가득 참", "QuotaExceededError");
    });
    expect(createRecordStore(EXAM).editNote(PLACE, 5, add(2))).toBe(false);
  });
});

describe("저장소", () => {
  test("지우기: 그 종목의 이력, 뺀 표시, 제출한 결과만 지운다. 푸는 중인 답과 다른 종목과 모르는 열쇠는 바이트까지 그대로다", () => {
    const run = (state: string) => JSON.stringify({ v: 2, answers: { 1: 1 }, current: 1, run: { state } });
    const kept = {
      "cbt:made-2026-2-1": run("running"),
      "cbt:made-2026-2-2": run("untimed"),
      "cbt:made-2025-1-1": '{"v":1,"answers":{"1":1},"current":1}',
      "cbt:made-2025-2-1": JSON.stringify({ v: 2, answers: { 1: 1 }, current: 1, run: null }),
      "cbt:made-2025-2-2": "{",
      "cbt:made-x-2026-1-1": run("submitted"),
      "cbt-log:made-x-2026-1-1": log(graded(1, [1, 1])),
      "cbt:other-2026-1-1": run("submitted"),
      "cbt-log:other-2026-1-1": log(graded(1, [1, 1])),
      "cbt-note:other-2026-1-1": '{"v":1,"at":1,"removed":[1]}',
      "cbt-log:made-설정": "그대로",
    };
    put({
      ...kept,
      [LOG]: log(graded(1, [1, 1])),
      [NOTE]: '{"v":1,"at":1,"removed":[1]}',
      "cbt:made-2026-1-1": run("submitted"),
      "cbt:made-1999-1-1": run("submitted"),
      "cbt-log:made-1999-1-1": log(graded(1, [1])),
    });
    expect(createRecordStore(EXAM).clear()).toBe(true);
    expect(Object.fromEntries(Object.keys(window.localStorage).map((key) => [key, get(key)]))).toEqual(kept);
  });

  test("제출한 결과부터 지운다: 그것을 지우지 못하면 false이고, 이력은 건드리지 않아 결과만 남지 않는다", () => {
    const result = JSON.stringify({ v: 2, answers: {}, current: 1, run: { state: "submitted" } });
    put({ [LOG]: log(graded(1, [1, 1])), "cbt:made-2026-1-1": result });
    const before = get(LOG);
    const remove = Storage.prototype.removeItem;
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function (this: Storage, key: string) {
      if (key.startsWith("cbt:")) throw new DOMException("막음", "SecurityError");
      remove.call(this, key);
    });
    expect(createRecordStore(EXAM).clear()).toBe(false);
    expect(get(LOG)).toBe(before);
  });

  test("바뀌지 않으면 같은 글자이고, 바꾼 것과 다른 탭의 변화와 뒤로 가기 캐시를 알린다", () => {
    put({ [LOG]: log(graded(5, [1, 0], [2, 3, 4])) });
    const store = createRecordStore(EXAM);
    expect(store.getSnapshot()).toBe(store.getSnapshot());
    expect(store.getServerSnapshot()).toBeNull();
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    store.editNote(PLACE, 5, () => [2]);
    store.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: LOG }));
    window.dispatchEvent(new Event("pageshow"));
    expect(listener).toHaveBeenCalledTimes(4);
    stop();
    window.dispatchEvent(new Event("pageshow"));
    expect(listener).toHaveBeenCalledTimes(4);
  });

  test("저장소가 막혀 있으면 빈 글자이고 넘어지지 않는다", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("막음", "SecurityError");
    });
    expect(createRecordStore(EXAM).getSnapshot()).toBe("");
    expect(createRecordStore(EXAM).editNote(PLACE, 1, () => [1])).toBe(false);
  });
});
