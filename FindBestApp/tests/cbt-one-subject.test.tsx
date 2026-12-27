import path from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import CbtPage from "@/app/[exam]/[year]/[session]/cbt/page";
import RecordPage from "@/app/[exam]/record/page";
import {
  DIVIDED_SESSIONS,
  EXAM_ID,
  makeInventedRound,
  makeTempRoot,
  pageProps,
  removeDir,
  setExamsDir,
} from "./exams/helpers";

// 교시의 과목 가운데 일부만 푼 풀이(W-14). 푸는 화면에서 제출한 것이 결과 화면, 지난 풀이, 기록 쪽에 어떻게 나오는가.
// 회차와 정답은 모두 지어낸 것이다: 정답은 1번부터 ①②③④⑤가 되풀이된다. 2020년은 2차가 두 교시, 2016년은 한 교시(과목 셋)다.
// 셈과 저장의 꼴은 `cbt/grade.test.ts`와 `cbt/record.test.ts`가 본다.

const DAY = 86_400_000;
/** 기기의 시간대로 2026년 1월 2일 낮. */
const START = new Date(2026, 0, 2, 12).getTime();
const [GA, NA, DA, RA, MA] = ["가", "나", "다", "라", "마"].map((name) => `지어낸 과목 ${name}`);
const FIRST = "2020년 제31회 1차 1교시";
const LOG = "cbt-log:gongin-2020-1-1";
const NOTE = "cbt-note:gongin-2020-1-1";

let root = "";
/** 전항 정답인 문항의 번호. */
let voids: number[] = [];
let online = true;

beforeAll(() => {
  root = makeTempRoot("one-subject");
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
  voids = [];
  online = true;
  vi.stubGlobal("fetch", async (url: string) => {
    if (!online) throw new TypeError("Failed to fetch");
    const count = url.includes("/2016/2-1/") ? 120 : url.includes("/2-2/") ? 40 : 80;
    return Response.json({ answers: range(1, count).map((number) => (voids.includes(number) ? [1, 2, 3, 4, 5] : [right(number)])) });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setExamsDir(null);
});

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const right = (number: number) => ((number - 1) % 5) + 1;
/** 그 번호들을 맞게 고른 답. */
const hit = (from: number, to: number) => Object.fromEntries(range(from, to).map((number) => [number, right(number)]));
const miss = (number: number) => ({ [number]: (right(number) % 5) + 1 });

const openTab = async (place = "2020/1-1") => {
  const [year, session] = place.split("/");
  setExamsDir(path.join(root, year));
  const page = await CbtPage(pageProps({ exam: EXAM_ID, year, session }));
  return act(async () => render(page).container);
};
const open = (place?: string) => {
  cleanup();
  return openTab(place);
};
const openRecordTab = async (year = "2020") => {
  setExamsDir(path.join(root, year));
  return render(await RecordPage(pageProps({ exam: EXAM_ID }))).container;
};
const openRecord = (year?: string) => {
  cleanup();
  return openRecordTab(year);
};

const press = (name: string, container: HTMLElement = document.body) =>
  act(async () => void fireEvent.click(within(container).getByRole("button", { name })));
/** 시작한 뒤 그 답을 고르고 제출 확인 창을 연다. */
async function fill(container: HTMLElement, answers: Record<number, number>): Promise<void> {
  await press("시간 없이 풀기", container);
  for (const [number, choice] of Object.entries(answers)) {
    fireEvent.click(container.querySelector(`input[name="q-${number}"][value="${choice}"]`) as Element);
  }
  await press("제출", container);
}
/** 시간을 재며 시작해 그 답을 고르고, 시험 시간이 끝나게 한다. */
async function runOut(container: HTMLElement, answers: Record<number, number>): Promise<void> {
  await press("시간 재고 풀기", container);
  for (const [number, choice] of Object.entries(answers)) {
    fireEvent.click(container.querySelector(`input[name="q-${number}"][value="${choice}"]`) as Element);
  }
  vi.setSystemTime(Date.now() + DAY);
  await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
}
/** 그 교시를 새로 풀어 제출한다. 앞의 결과가 있으면 "다시 풀기"부터 한다. 한 번에 하루가 간다. */
async function solve(answers: Record<number, number>, place?: string): Promise<HTMLElement> {
  const container = await open(place);
  if (within(container).queryByRole("button", { name: "다시 풀기" }) !== null) {
    await press("다시 풀기");
    await press("시작 화면으로");
  }
  await fill(container, answers);
  await press("제출하기");
  vi.setSystemTime(Date.now() + DAY);
  return container;
}

const panel = (container: HTMLElement) => container.querySelector("[data-panel]")?.textContent ?? "";
const cards = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("[data-panel] > ul > li"), (item) => item.textContent);
const judgement = () => screen.getByRole("region", { name: /차 합격 기준$/ }).textContent ?? "";
const listItems = (name: string) =>
  within(screen.getByRole("region", { name }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);
/** 과목 이름, 묶음 이름, 번호들. 결과 화면의 번호와 오답노트에 함께 쓴다. */
const groups = (container: Element | null) =>
  Array.from(container?.querySelectorAll('[role="group"]') ?? [], (group) => [
    group.closest("section")?.querySelector("h4")?.textContent,
    group.getAttribute("aria-label"),
    Array.from(group.querySelectorAll(group.querySelector("li") === null ? "button" : "li"), (item) =>
      Number.parseInt(item.textContent ?? "", 10),
    ),
  ]);
const note = () => groups(document.querySelector("[data-note]"));

/** 두 과목을 모두 풀고(가 30개, 나 20개 맞음), 다음에 나만 푼다(32개 맞음). 틀리게 고른 것은 31번, 61번과 73번이다. */
const BOTH = { ...hit(1, 30), ...miss(31), ...hit(41, 60), ...miss(61) };
const ONLY_NA = { ...hit(41, 72), ...miss(73) };

describe("기록 쪽", () => {
  test("앞 기록이 남는다: 과목마다 그 과목을 푼 마지막 풀이의 정답률과 번호가 나온다", async () => {
    await solve(BOTH);
    await solve(ONLY_NA);
    const container = await openRecord();
    expect(listItems("과목별 정답률").slice(0, 2)).toEqual([
      `1차${GA}정답률 75% 맞은 문항 30/40채점된 과목 가운데 정답률이 가장 낮습니다.`,
      `1차${NA}정답률 80% 맞은 문항 32/40`,
    ]);
    expect(note()).toEqual([
      [GA, "틀린 문항", [31]],
      [GA, "답하지 않은 문항", range(32, 40)],
      [NA, "틀린 문항", [73]],
      [NA, "답하지 않은 문항", range(74, 80)],
    ]);
    expect(listItems(`${FIRST} 지난 풀이`)).toEqual([
      `2026년 1월 3일${GA} 풀지 않음${NA} 80점시간 없이 풀었습니다.`,
      `2026년 1월 2일${GA} 75점${NA} 50점시간 없이 풀었습니다.`,
    ]);
    expect(container.textContent).not.toContain("교시마다 채점한 마지막 풀이");
  });

  test("한 번도 풀지 않은 과목은 풀지 않았다고 하고, 노트에도 없고, 가장 낮다고 하지 않는다", async () => {
    await solve(ONLY_NA);
    await openRecord();
    expect(listItems("과목별 정답률").slice(0, 2)).toEqual([
      `1차${GA}아직 풀지 않았습니다.`,
      `1차${NA}정답률 80% 맞은 문항 32/40`,
    ]);
    expect(note().map(([subject]) => subject)).toEqual([NA, NA]);
  });

  test("채점하지 못한 풀이에서는 답한 과목만 채점하지 못했다고 한다", async () => {
    online = false;
    await solve(ONLY_NA);
    await solve({ 1: 1 }, "2020/2-1");
    window.localStorage.setItem("cbt-log:gongin-2020-2-2", JSON.stringify({ v: 1, attempts: [{ at: 1, elapsed: null, late: false, answers: { 1: 1 }, result: { correct: [1], voidUnanswered: 0 } }] }));
    await openRecord();
    expect(listItems("과목별 정답률")).toEqual([
      `1차${GA}아직 풀지 않았습니다.`,
      `1차${NA}아직 채점하지 못했습니다.`,
      `2차${DA}아직 채점하지 못했습니다.`,
      `2차${RA}아직 풀지 않았습니다.`,
      `2차${MA}정답률 2.5% 맞은 문항 1/40`,
    ]);
  });

  test("답이 하나도 없는 풀이는 지금처럼 모든 과목이 0점이고, 그것이 마지막 풀이가 된다", async () => {
    await solve(BOTH);
    const container = await solve({});
    expect(cards(container).map((text) => text?.includes("0점 과락(40점 미만)맞은 문항 0/40, 정답률 0%"))).toEqual([true, true]);
    expect(judgement()).toContain("합격 기준을 넘지 못했습니다.1차 2과목 평균 0점");
    await openRecord();
    expect(listItems("과목별 정답률").slice(0, 2)).toEqual([`1차${GA}정답률 0% 맞은 문항 0/40`, `1차${NA}정답률 0% 맞은 문항 0/40`]);
    expect(note()).toEqual([[GA, "답하지 않은 문항", range(1, 40)], [NA, "답하지 않은 문항", range(41, 80)]]);
  });
});

describe("노트에서 빼기", () => {
  const names = () => note().flatMap(([, , numbers]) => numbers as number[]);
  const remove = (number: number, container?: HTMLElement) => press(`${FIRST} ${number}번 빼기`, container);

  test("풀이가 다른 두 과목에서 하나씩 빼면 새로 고쳐도 둘 다 빠져 있고, 되돌리기가 저마다 듣는다", async () => {
    await solve(BOTH);
    await solve(ONLY_NA);
    await openRecord();
    const all = names();
    await remove(31);
    await remove(73);
    await openRecord();
    expect(names()).toEqual(all.filter((number) => number !== 31 && number !== 73));
    for (const number of [32, 74]) {
      await remove(number);
      expect(names()).not.toContain(number);
      await press("되돌리기");
      expect(names()).toContain(number);
    }
    expect(names()).not.toContain(31);
    expect(names()).not.toContain(73);
    await press("뺀 문항 2개 다시 넣기");
    expect(names()).toEqual(all);
    await openRecord();
    expect(names()).toEqual(all);
  });

  test("한 과목만 다시 제출하면 그 과목의 뺀 표시만 풀린다", async () => {
    await solve(BOTH);
    await openRecord();
    await remove(31);
    await remove(61);
    await solve({ ...miss(61), ...hit(41, 60) });
    await openRecord();
    expect(names()).not.toContain(31);
    expect(names()).toContain(61);
  });

  test("두 탭에서 풀이가 다른 두 과목의 문항을 하나씩 빼면 둘 다 남는다", async () => {
    await solve(BOTH);
    await solve(ONLY_NA);
    cleanup();
    const [a, b] = [await openRecordTab(), await openRecordTab()];
    await remove(31, a);
    // 이 탭은 앞의 탭이 뺀 것을 아직 모른다.
    await remove(73, b);
    await openRecord();
    expect([names().includes(31), names().includes(73)]).toEqual([false, false]);
  });

  test("다른 과목만 새로 제출돼도 되돌리기 줄이 남고, 그 과목이면 사라진다", async () => {
    await solve(BOTH);
    const container = await openRecord();
    await remove(31);
    const attempts = JSON.parse(window.localStorage.getItem(LOG) ?? "").attempts;
    const add = (at: number, answers: object, correct: number[], missed: number[]) => {
      attempts.push({ at, elapsed: null, late: false, answers, result: { correct, voidUnanswered: 0, missed } });
      window.localStorage.setItem(LOG, JSON.stringify({ v: 1, attempts }));
      return act(async () => void window.dispatchEvent(new StorageEvent("storage", { key: LOG })));
    };
    const undo = () => within(container).queryByRole("button", { name: "되돌리기" });
    await add(START + DAY, hit(41, 80), [0, 40], range(1, 40));
    expect(names()).toEqual(range(32, 40));
    expect(undo()).not.toBeNull();
    await add(START + 2 * DAY, hit(1, 39), [39, 0], range(40, 80));
    expect(names()).toEqual([40]);
    expect(undo()).toBeNull();
  });
});

describe("앞 판의 저장 값", () => {
  test("풀지 않은 과목을 0점으로 적은 이력과 `v: 1`의 뺀 표시를 그대로 읽는다", async () => {
    const errors = vi.spyOn(console, "error");
    const attempt = (at: number, answers: object, correct: number[], missed: number[]) => ({
      at,
      elapsed: null,
      late: false,
      answers,
      result: { correct, voidUnanswered: 0, missed },
    });
    const log = JSON.stringify({
      v: 1,
      attempts: [
        attempt(START - 2 * DAY, { ...hit(1, 38), ...hit(41, 80) }, [38, 40], [39, 40]),
        attempt(START - DAY, hit(41, 78), [0, 38], [...range(1, 40), 79, 80]),
      ],
    });
    window.localStorage.setItem(LOG, log);
    window.localStorage.setItem(NOTE, JSON.stringify({ v: 1, at: START - DAY, removed: [1, 80] }));
    await openRecord();
    expect(note()).toEqual([[GA, "답하지 않은 문항", [39, 40]], [NA, "답하지 않은 문항", [79]]]);
    expect(listItems("과목별 정답률").slice(0, 2).map((text) => /[\d.]+%/.exec(text ?? "")?.[0])).toEqual(["95%", "95%"]);
    await press(`${FIRST} 39번 빼기`);
    expect(note()).toEqual([[GA, "답하지 않은 문항", [40]], [NA, "답하지 않은 문항", [79]]]);
    expect(window.localStorage.getItem(LOG)).toBe(log);
    expect(errors).not.toHaveBeenCalled();
  });
});

describe("결과 화면", () => {
  test("풀지 않은 과목에는 이름과 `풀지 않음`만 있고, 그 번호가 답하지 않은 문항에 없고, 판정과 평균이 없다", async () => {
    const container = await solve(ONLY_NA);
    expect(cards(container)).toEqual([`${GA}풀지 않음`, `${NA}80점 과락 아님맞은 문항 32/40, 정답률 80%`]);
    expect(groups(container.querySelector('[aria-labelledby="review-heading"]'))).toEqual([
      [NA, "틀린 문항", [73]],
      [NA, "답하지 않은 문항", range(74, 80)],
    ]);
    expect(panel(container)).toContain("답한 문항 33개, 답하지 않은 문항 7개");
    expect(judgement()).toContain(`풀지 않은 과목이 있어 1차의 합격 기준을 볼 수 없습니다: ${GA}`);
    expect(judgement()).not.toMatch(/넘었습니다|넘지 못했습니다|평균 [\d.]+점(?! 이상)|과락/);
  });

  test("틀린 문항만 볼 때는 풀지 않은 과목을 건너뛰고, 모두 보기로는 그 과목의 문항도 본다", async () => {
    const container = await solve(ONLY_NA);
    const shown = () => container.querySelector("form:not([hidden]) [data-item]:not([hidden]) article")?.id;
    await press("73번");
    await press("틀린 문항만");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "이전" }).disabled).toBe(true);
    await press("결과로 돌아가기");
    await press("1번부터 모두 보기");
    expect(shown()).toBe("q-1");
    expect(container.querySelector("[data-grade]")?.textContent).toBe("답 없음: 내 답 없음, 정답 ①");
    await press("다음");
    expect(shown()).toBe("q-2");
  });

  test("푼 과목을 다 맞혔어도 모든 문항을 맞혔다고 하지 않는다", async () => {
    const container = await solve(hit(41, 80));
    expect(panel(container)).toContain("푼 과목의 문항을 모두 맞혔습니다.");
    await press("1번부터 모두 보기");
    expect(container.textContent).not.toContain("모든 문항을 맞혔습니다.");
  });

  test("지난 풀이: 결과 화면과 시작 화면의 이력도 0점이 아니라 풀지 않음이다", async () => {
    await solve(ONLY_NA);
    const past = [`2026년 1월 2일${GA} 풀지 않음${NA} 80점시간 없이 풀었습니다.`];
    await solve(BOTH);
    expect(listItems("지난 풀이")).toEqual(past);
    await press("다시 풀기");
    await press("시작 화면으로");
    expect(listItems("지난 풀이")[1]).toBe(past[0]);
  });

  test("풀지 않은 과목의 전항 정답은 틀린 것으로 셈했다는 수에 들지 않는다", async () => {
    voids = [1, 2, 80];
    const container = await solve(ONLY_NA);
    expect(panel(container)).toContain("전항 정답인 문항 1개에 답하지 않아 틀린 것으로 셈했습니다.");
    await openRecord();
    expect(listItems(`${FIRST} 지난 풀이`)[0]).toContain("전항 정답 1개에 답하지 않아");
    voids = [1, 2];
    expect(panel(await solve(ONLY_NA))).not.toContain("전항");
  });
});

describe("2차의 판정", () => {
  test("다른 교시에서 풀지 않은 과목이 있으면 이 교시의 화면도 판정하지 않고 그 과목을 적는다", async () => {
    await solve(hit(1, 40), "2020/2-1");
    expect(judgement()).toContain("2차의 합격 기준은 2교시까지 풀어야 볼 수 있습니다.");
    expect(judgement()).toContain(`풀지 않은 과목이 있어 2차의 합격 기준을 볼 수 없습니다: ${RA}`);
    await solve(hit(1, 40), "2020/2-2");
    expect(judgement()).toContain(`풀지 않은 과목이 있어 2차의 합격 기준을 볼 수 없습니다: ${RA}`);
    expect(judgement()).not.toMatch(/넘었습니다|넘지 못했습니다|평균 [\d.]+점(?! 이상)|과락/);
    await solve(hit(1, 80), "2020/2-1");
    expect(judgement()).toContain("합격 기준을 넘었습니다.2차 3과목 평균 100점");
  });

  test("과목 셋이 한 교시인 해에 하나만 풀면 나머지 둘을 적는다. 기록 쪽도 푼 과목만 바꾼다", async () => {
    await solve({ ...hit(1, 10), ...hit(41, 60), ...hit(81, 110) }, "2016/2-1");
    const container = await solve(hit(41, 80), "2016/2-1");
    expect(cards(container)).toEqual([`${DA}풀지 않음`, `${RA}100점 과락 아님맞은 문항 40/40, 정답률 100%`, `${MA}풀지 않음`]);
    expect(judgement()).toContain(`볼 수 없습니다: ${DA}, ${MA}`);
    expect(judgement()).not.toMatch(/넘었습니다|넘지 못했습니다|평균 [\d.]+점(?! 이상)/);
    await openRecord("2016");
    expect(listItems("과목별 정답률").slice(2).map((text) => /[\d.]+%/.exec(text ?? "")?.[0])).toEqual(["25%", "100%", "75%"]);
    expect(note()).toEqual([[DA, "답하지 않은 문항", range(11, 40)], [MA, "답하지 않은 문항", range(111, 120)]]);
  });
});

describe("제출 확인 창", () => {
  const text = () => screen.getByRole("dialog").textContent;
  const LEFT_OUT = "풀지 않은 과목은 이번 채점과 기록에서 빠집니다";

  test("풀지 않은 과목의 이름과, 이번 채점과 기록에서 빠진다는 글이 있다", async () => {
    await fill(await open(), { 41: 1 });
    expect(text()).toContain(`${LEFT_OUT}: ${GA}`);
    await press("돌아가기");
    cleanup();
    window.localStorage.clear();
    await fill(await open("2016/2-1"), { 120: 1 });
    expect(text()).toContain(`${LEFT_OUT}: ${DA}, ${RA}`);
  });

  test.each<[string, string, Record<number, number>]>([
    ["과목이 하나인 교시", "2020/2-2", { 1: 1 }],
    ["답이 하나도 없는 때", "2020/1-1", {}],
    ["과목마다 답이 하나라도 있는 때", "2020/1-1", { 1: 1, 80: 1 }],
  ])("%s에는 그 글이 없다. 시간이 끝났다는 창도 그렇다", async (_, place, answers) => {
    await fill(await open(place), answers);
    expect(text()).toContain("제출할까요?");
    expect(text()).not.toMatch(/풀지 않은 과목|빠집니다/);
    cleanup();
    window.localStorage.clear();
    await runOut(await open(place), answers);
    expect(text()).toContain("시험 시간이 끝났습니다");
    expect(text()).not.toMatch(/풀지 않은 과목|빠집니다/);
  });

  test("시간이 끝났다는 창에도 같은 글이 있고, 거기서 제출하면 그 과목이 빠진다", async () => {
    const container = await open("2016/2-1");
    await runOut(container, { 41: right(41) });
    expect(text()).toContain("답한 문항 1개, 답하지 않은 문항 119개");
    expect(text()).toContain(`${LEFT_OUT}: ${DA}, ${MA}`);
    await press("제출하기");
    expect(cards(container).map((card) => card?.includes("풀지 않음"))).toEqual([true, false, true]);
  });
});

describe("답안 표", () => {
  const sheet = () => screen.getByRole("dialog", { name: "답안 표" });
  const cell = (number: number) =>
    within(sheet()).getAllByRole("button").find((button) => button.getAttribute("aria-label")?.startsWith(`${number}번,`));
  const openSheet = () => act(async () => void fireEvent.click(screen.getByRole("button", { name: /^답안 표/ })));

  test("다시 볼 때 수가 결과 화면과 같고, 풀지 않은 과목은 글로 구별되며 눌러서 볼 수 있다", async () => {
    const container = await solve(ONLY_NA);
    expect(panel(container)).toContain("답한 문항 33개, 답하지 않은 문항 7개");
    await press("73번");
    expect(screen.getByRole("button", { name: /^답안 표/ }).textContent).toBe("답안 표 32/40 맞음");
    await openSheet();
    expect(sheet().textContent).toContain("맞은 문항 32개, 틀린 문항 1개, 답하지 않은 문항 7개");
    expect(sheet().textContent).toContain("풀지 않은 과목은 번호만 있습니다.");
    expect(within(sheet()).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([`${GA}: 풀지 않음`, NA]);
    expect([1, 40, 74].map((number) => [cell(number)?.textContent, cell(number)?.getAttribute("aria-label")])).toEqual([
      ["1", "1번, 풀지 않음"],
      ["40", "40번, 풀지 않음"],
      ["74–", "74번, 답 없음"],
    ]);
    await act(async () => void fireEvent.click(cell(5) as Element));
    expect(container.querySelector("form:not([hidden]) [data-item]:not([hidden]) article")?.id).toBe("q-5");
  });

  test.each<[string, Record<number, number>, string]>([
    ["모든 과목에 답이 있으면", BOTH, "맞은 문항 50개, 틀린 문항 2개, 답하지 않은 문항 28개"],
    ["답이 하나도 없으면", {}, "맞은 문항 0개, 틀린 문항 0개, 답하지 않은 문항 80개"],
  ])("다시 볼 때 %s 풀지 않은 과목이라는 말이 없다", async (_, answers, counts) => {
    await solve(answers);
    await press("1번부터 모두 보기");
    await openSheet();
    expect(sheet().textContent).toContain(counts);
    expect(sheet().textContent).not.toContain("풀지 않");
    expect(cell(40)?.textContent).toBe("40–");
  });

  test("푸는 동안에는 과목을 가르지 않는다", async () => {
    const container = await open();
    await press("시간 없이 풀기");
    fireEvent.click(container.querySelector('input[name="q-41"][value="1"]') as Element);
    await openSheet();
    expect(sheet().textContent).toContain("답한 문항 1개, 남은 문항 79개답하지 않은 문항은 번호 아래가 –입니다.");
    expect(sheet().textContent).not.toContain("풀지 않");
    expect([cell(1)?.textContent, cell(1)?.getAttribute("aria-label")]).toEqual(["1–", "1번, 답 없음"]);
  });
});
