// @vitest-environment node
import { describe, expect, test } from "vitest";
import { parseProgress, progressKey, serializeProgress } from "@/lib/cbt/progress";

// 저장 값의 꼴(W-2b-1 수용 기준 8). 하나라도 어긋난 값은 통째로 버린다.

describe("열쇠", () => {
  test("종목·연도·차수·교시가 다르면 열쇠가 다르다", () => {
    const place = { examId: "gongin", year: 2026, stage: 1, period: 1 };
    expect(progressKey(place)).toBe("cbt:gongin-2026-1-1");
    const others = [{ examId: "other" }, { year: 2025 }, { stage: 2 }, { period: 2 }];
    const keys = [place, ...others.map((change) => ({ ...place, ...change }))].map(progressKey);
    expect(new Set(keys).size).toBe(5);
  });
});

describe("읽기", () => {
  test("쓴 것을 그대로 읽는다", () => {
    const progress = { answers: { 1: 4, 80: 5 }, current: 20 };
    expect(parseProgress(serializeProgress(progress), 80)).toEqual(progress);
    expect(parseProgress('{"v":1,"answers":{},"current":1}', 40)).toEqual({ answers: {}, current: 1 });
  });

  test.each([
    ["저장이 없음", null],
    ["빈 글", ""],
    ["JSON이 아님", '{"v":1,'],
    ["객체가 아님", "3"],
    ["null", "null"],
    ["배열", "[]"],
    ["판 번호가 없음", '{"answers":{},"current":1}'],
    ["다른 판", '{"v":2,"answers":{},"current":1}'],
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
    expect(parseProgress(text, 80)).toBeNull();
  });
});
