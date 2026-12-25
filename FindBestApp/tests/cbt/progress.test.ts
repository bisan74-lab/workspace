// @vitest-environment node
import { describe, expect, test } from "vitest";
import { logKey, parseProgress, progressKey, serializeProgress } from "@/lib/cbt/progress";
import type { Run } from "@/lib/cbt/run";

// 저장 값의 꼴(W-2b-1 수용 기준 8, W-2b-2의 `run`). 하나라도 어긋난 값은 통째로 버린다.

const LIMIT = 100 * 60_000;
const parse = (text: string | null, count = 80) => parseProgress(text, count, LIMIT);

describe("열쇠", () => {
  test("종목·연도·차수·교시가 다르면 열쇠가 다르다", () => {
    const place = { examId: "gongin", year: 2026, stage: 1, period: 1 };
    expect(progressKey(place)).toBe("cbt:gongin-2026-1-1");
    expect(logKey(place)).toBe("cbt-log:gongin-2026-1-1");
    const others = [{ examId: "other" }, { year: 2025 }, { stage: 2 }, { period: 2 }];
    const keys = [place, ...others.map((change) => ({ ...place, ...change }))].map(progressKey);
    expect(new Set(keys).size).toBe(5);
  });
});

describe("읽기", () => {
  test.each<[string, Run | null]>([
    ["시작하지 않음", null],
    ["시간을 재는 중", { state: "running", endsAt: 1_800_000_000_000 }],
    ["멈춤", { state: "paused", left: 4_200_000 }],
    ["시간이 끝난 뒤 계속", { state: "over" }],
    ["시간 없이", { state: "untimed" }],
    ["제출함", { state: "submitted", at: 1_800_000_000_000, elapsed: LIMIT, late: true }],
    ["시간 없이 풀고 제출함", { state: "submitted", at: 1_800_000_000_000, elapsed: null, late: false }],
    [
      "채점함",
      { state: "submitted", at: 1, elapsed: 1, late: false, result: { correct: [40, 0], voidUnanswered: 1 } },
    ],
  ])("쓴 것을 그대로 읽는다: %s", (_, run) => {
    const progress = { answers: { 1: 4, 80: 5 }, current: 20, run };
    expect(parse(serializeProgress(progress))).toEqual(progress);
  });

  test("시계가 없던 판(v 1)의 답과 자리를 받고, 시작하지 않은 풀이로 읽는다", () => {
    expect(parse('{"v":1,"answers":{"3":2},"current":20}')).toEqual({ answers: { 3: 2 }, current: 20, run: null });
    expect(parse('{"v":1,"answers":{},"current":1}', 40)).toEqual({ answers: {}, current: 1, run: null });
  });

  test.each([
    ["저장이 없음", null],
    ["빈 글", ""],
    ["JSON이 아님", '{"v":1,'],
    ["객체가 아님", "3"],
    ["null", "null"],
    ["배열", "[]"],
    ["판 번호가 없음", '{"answers":{},"current":1}'],
    ["모르는 판", '{"v":3,"answers":{},"current":1,"run":null}'],
    ["판 번호가 글자", '{"v":"2","answers":{},"current":1,"run":null}'],
    ["답이 없음", '{"v":1,"current":1}'],
    ["답이 배열", '{"v":1,"answers":[1,2],"current":1}'],
    ["답이 6", '{"v":1,"answers":{"1":3,"2":6},"current":1}'],
    ["답이 0", '{"v":1,"answers":{"1":0},"current":1}'],
    ["답이 소수", '{"v":1,"answers":{"1":1.5},"current":1}'],
    ["답이 글자", '{"v":1,"answers":{"1":"3"},"current":1}'],
    ["없는 번호 81", '{"v":1,"answers":{"1":3,"81":3},"current":1}'],
    ["없는 번호 0", '{"v":1,"answers":{"0":3},"current":1}'],
    ["번호가 아닌 열쇠", '{"v":1,"answers":{"가":3},"current":1}'],
    ["번호의 다른 꼴", '{"v":1,"answers":{"01":3},"current":1}'],
    ["보던 문항이 없음", '{"v":1,"answers":{}}'],
    ["보던 문항이 81", '{"v":1,"answers":{},"current":81}'],
  ])("%s: 버린다", (_, text) => {
    expect(parse(text)).toBeNull();
  });

  test.each([
    ["없음", undefined],
    ["글자", "running"],
    ["모르는 상태", { state: "stopped" }],
    ["끝나는 때가 없음", { state: "running" }],
    ["끝나는 때가 글자", { state: "running", endsAt: "1" }],
    ["남은 시간이 음수", { state: "paused", left: -1 }],
    ["남은 시간이 시험 시간보다 큼", { state: "paused", left: LIMIT + 1 }],
    ["제출한 때가 없음", { state: "submitted", elapsed: 1, late: false }],
    ["걸린 시간이 시험 시간보다 큼", { state: "submitted", at: 1, elapsed: LIMIT + 1, late: false }],
    ["늦었는지가 없음", { state: "submitted", at: 1, elapsed: 1 }],
  ])("상태가 어긋나면 버린다: %s", (_, run) => {
    expect(parse(JSON.stringify({ v: 2, answers: {}, current: 1, run }))).toBeNull();
  });

  test.each([
    ["글자", "80점"],
    ["맞은 수가 없음", { voidUnanswered: 0 }],
    ["맞은 수가 음수", { correct: [-1, 3], voidUnanswered: 0 }],
    ["맞은 수가 문항 수보다 큼", { correct: [81, 0], voidUnanswered: 0 }],
    ["맞은 수가 소수", { correct: [1.5, 0], voidUnanswered: 0 }],
    ["전항 정답의 수가 없음", { correct: [1, 0] }],
  ])("채점 결과만 어긋나면 답을 살리고 채점하지 않은 것으로 읽는다: %s", (_, result) => {
    const run = { state: "submitted", at: 1, elapsed: 1, late: false };
    const text = JSON.stringify({ v: 2, answers: { 1: 4 }, current: 1, run: { ...run, result } });
    expect(parse(text)).toEqual({ answers: { 1: 4 }, current: 1, run });
  });
});
