import path from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import CbtPage from "@/app/[exam]/[year]/[session]/cbt/page";
import {
  DIVIDED_SESSIONS,
  editJson,
  EXAM_ID,
  makeInventedRound,
  makeOneRound,
  makeTempRoot,
  pageProps,
  removeDir,
  RENDER_CASES,
  setExamsDir,
} from "./exams/helpers";

// 채점한 문항 다시 보기(W-3b). 정답은 모두 지어낸 것이다: 1번부터 ①②③④⑤가 되풀이되고,
// 2번은 복수 정답 ②④, 3번은 전항 정답이다. 33번(수식 보기)의 글만 실제 2026년의 것이다.

const COUNTS: Record<string, number> = { "2020/1-1": 80, "2016/2-1": 120, "2026/1-1": 80 };
const KEY = (place: string) =>
  Array.from({ length: COUNTS[place] }, (_, i) => (i === 1 ? [2, 4] : i === 2 ? [1, 2, 3, 4, 5] : [(i % 5) + 1]));
const FIRST = "지어낸 과목 가";
const SECOND = "지어낸 과목 나";

let root = "";
let online = true;

beforeAll(() => {
  root = makeTempRoot("cbt-review");
  makeInventedRound(path.join(root, "2020"), 2020, DIVIDED_SESSIONS);
  makeInventedRound(path.join(root, "2016"), 2016);
  makeOneRound(path.join(root, "2026"));
  editJson(path.join(root, "2026"), `${EXAM_ID}/2026/1-1.json`, (draft) => {
    RENDER_CASES.forEach((question, i) => {
      draft.questions[i] = { ...question, number: i + 1 };
    });
  });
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
  window.localStorage.clear();
  // 앞 테스트가 남긴 뒤로 가기 층(W-2c)과 거기서 내려오던 일을 치운다.
  window.history.pushState(null, "");
  online = true;
  vi.stubGlobal("fetch", async (url: string) => {
    if (!online) throw new TypeError("Failed to fetch");
    return Response.json({ answers: KEY(/^\/gongin\/(.+)\/answers\.json$/.exec(url)?.[1] ?? "") });
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setExamsDir(null);
});

const storageKey = (place: string) => `cbt:gongin-${place.replace("/", "-")}`;
const stored = (place = "2020/1-1") => JSON.parse(window.localStorage.getItem(storageKey(place)) ?? "null");

const load = (place: string) => {
  const [year, session] = place.split("/");
  setExamsDir(path.join(root, year));
  return CbtPage(pageProps({ exam: EXAM_ID, year, session }));
};

/** 그 답으로 제출해 둔 풀이를 연다. */
async function open(answers: Record<number, number>, place = "2020/1-1"): Promise<HTMLElement> {
  cleanup();
  const run = { state: "submitted", at: 1000, elapsed: 1000, late: false };
  window.localStorage.setItem(storageKey(place), JSON.stringify({ v: 2, answers, current: 1, run }));
  const page = await load(place);
  return act(async () => render(page).container);
}

/** 모두 맞힌 답. `changes`의 문항만 다르게 고르거나(1~5) 비운다(0). */
function answersWith(changes: Record<number, number>, place = "2020/1-1"): Record<number, number> {
  const all = KEY(place).map((accepted, i) => [i + 1, changes[i + 1] ?? accepted[0]]);
  return Object.fromEntries(all.filter(([, choice]) => choice !== 0));
}

const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
/** 답안 표의 단추. 창이 닫혀 있어도 찾는다. */
const cell = (name: string) => screen.getByRole("button", { name, hidden: true });
const visible = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("form:not([hidden]) [data-item]:not([hidden]) article"), ({ id }) => id);
const radios = (container: HTMLElement, number: number) =>
  Array.from(container.querySelectorAll<HTMLInputElement>(`input[name="q-${number}"]`));
/** 문항의 보기마다 줄에 붙은 표시의 글. */
const marks = (container: HTMLElement, number: number) =>
  radios(container, number).map((radio) =>
    Array.from(radio.closest("label")?.querySelectorAll("[data-grade-marks] > *") ?? [], (mark) => mark.textContent).join(),
  );
const line = (container: HTMLElement) => container.querySelector("[data-grade]")?.textContent ?? null;
/** 결과 화면에서 한 과목의 번호 단추들. */
const listed = (subject: string, group: string) => {
  const region = screen.queryByRole("region", { name: `${subject} 다시 볼 문항` });
  const found = region === null ? null : within(region).queryByRole("group", { name: group });
  return found === null ? [] : within(found).getAllByRole("button").map(({ textContent }) => textContent);
};
const GRADE_WORDS = /내 답|정답 [①②③④⑤]|복수 정답|전항 정답|맞음|틀림|틀린 문항|문항 다시 보기/;

describe("결과 화면의 번호", () => {
  test("과목마다 틀린 문항과 답하지 않은 문항이 따로 있고 수가 점수와 맞는다. 누르면 그 문항이 열린다", async () => {
    const container = await open(answersWith({ 1: 5, 7: 0, 40: 1, 41: 0, 80: 0 }));
    expect(listed(FIRST, "틀린 문항")).toEqual(["1번", "40번"]);
    expect(listed(FIRST, "답하지 않은 문항")).toEqual(["7번"]);
    expect(listed(SECOND, "틀린 문항")).toEqual([]);
    expect(listed(SECOND, "답하지 않은 문항")).toEqual(["41번", "80번"]);
    const correct = Array.from(container.querySelectorAll("[data-panel] li"), ({ textContent }) => textContent);
    expect(correct.map((text) => /맞은 문항 (\d+\/\d+)/.exec(text ?? "")?.[1])).toEqual(["37/40", "38/40"]);

    await press("40번");
    expect(visible(container)).toEqual(["q-40"]);
    expect(document.activeElement?.id).toBe("q-40-heading");
    expect(screen.queryByRole("region", { name: "채점 결과" })).toBeNull();
    await press("결과로 돌아가기");
    expect(visible(container)).toEqual([]);
    expect(document.activeElement?.textContent).toBe("채점 결과");
  });

  test("한 교시뿐인 2차: 120문항이 과목 셋에 나뉘고 120번까지 열린다. 교시라는 말이 없다", async () => {
    const container = await open(answersWith({ 1: 5, 41: 5, 81: 5, 120: 1 }, "2016/2-1"), "2016/2-1");
    expect(["다", "라", "마"].map((name) => listed(`지어낸 과목 ${name}`, "틀린 문항"))).toEqual([
      ["1번"],
      ["41번"],
      ["81번", "120번"],
    ]);
    await press("120번");
    expect(visible(container)).toEqual(["q-120"]);
    expect(line(container)).toBe("틀림: 내 답 ①, 정답 ⑤");
    expect(container.textContent).not.toMatch(/\d교시/);
  });
});

describe("문항의 표시", () => {
  test("고른 보기와 정답인 보기에 글자가 붙고 라디오의 이름에도 들어 있다. 답은 바꿀 수 없다", async () => {
    const container = await open(answersWith({ 1: 5, 7: 0 }));
    const names = radios(container, 1).map((radio) => radio.getAttribute("aria-label"));
    await press("1번");
    expect(marks(container, 1)).toEqual(["정답", "", "", "", "내 답"]);
    expect(line(container)).toBe("틀림: 내 답 ⑤, 정답 ①");
    expect(radios(container, 1).map((radio) => radio.getAttribute("aria-label"))).toEqual([
      `${names[0]}, 정답`,
      ...names.slice(1, 4),
      `${names[4]}, 내 답`,
    ]);
    expect(radios(container, 1).every((radio) => radio.disabled)).toBe(true);
    expect(screen.queryByRole("button", { name: "답 지우기" })).toBeNull();
    const before = stored();
    fireEvent.click(radios(container, 1)[2].closest("label") as Element);
    expect(stored()).toEqual(before);
    expect(radios(container, 1).map((radio) => radio.checked)).toEqual([false, false, false, false, true]);

    fireEvent.click(cell("6번, 1번 고름, 맞음"));
    expect(marks(container, 6)).toEqual(["내 답,정답", "", "", "", ""]);
    expect(line(container)).toBe("맞음: 내 답 ①, 정답 ①");
    fireEvent.click(cell("7번, 답 없음"));
    expect(marks(container, 7)).toEqual(["", "정답", "", "", ""]);
    expect(line(container)).toBe("답 없음: 내 답 없음, 정답 ②");
  });

  test("복수 정답과 전항 정답", async () => {
    const container = await open(answersWith({ 2: 1, 3: 5 }));
    await press("2번");
    expect(marks(container, 2)).toEqual(["내 답", "정답", "", "정답", ""]);
    expect(line(container)).toBe("틀림: 내 답 ①, 복수 정답 ②, ④(하나만 골라도 맞음)");
    await press("다음");
    expect(marks(container, 3)).toEqual(["정답", "정답", "정답", "정답", "내 답,정답"]);
    expect(line(container)).toBe("맞음: 내 답 ⑤, 전항 정답(어느 보기를 골라도 맞음)");
    expect(listed(FIRST, "답하지 않은 문항")).toEqual([]);
  });

  test("수식 보기와 표로 된 보기에도 같다", async () => {
    const container = await open(answersWith({ 6: 3, 33: 5 }, "2026/1-1"), "2026/1-1");
    await press("6번");
    expect(container.querySelectorAll("#q-6 tr[data-choice-row]")).toHaveLength(5);
    expect(marks(container, 6)).toEqual(["정답", "", "내 답", "", ""]);
    expect(radios(container, 6)[0].getAttribute("aria-label")).toBe("① 바람의 세기 세짐 물결의 높이 높아짐, 정답");
    fireEvent.click(cell("33번, 5번 고름, 틀림"));
    expect(marks(container, 33)).toEqual(["", "", "정답", "", "내 답"]);
    expect(radios(container, 33)[2].getAttribute("aria-label")).toMatch(/^③ .*분수 끝.*, 정답$/);
    expect(radios(container, 33)[4].getAttribute("aria-label")).toMatch(/^⑤ 분수 시작 .*100,000,000, 내 답$/);
  });
});

describe("다니기", () => {
  test("틀린 문항만 켜면 틀린 문항과 답하지 않은 문항 사이로만 가고, 끄면 모두를 다닌다", async () => {
    const container = await open(answersWith({ 5: 1, 20: 0, 60: 3 }));
    await press("5번");
    await press("다음");
    expect(visible(container)).toEqual(["q-6"]);
    expect(button("틀린 문항만").getAttribute("aria-pressed")).toBe("false");
    await press("틀린 문항만");
    expect(button("틀린 문항만").getAttribute("aria-pressed")).toBe("true");
    expect(visible(container)).toEqual(["q-6"]);
    await press("다음");
    expect(visible(container)).toEqual(["q-20"]);
    await press("다음");
    expect(visible(container)).toEqual(["q-60"]);
    expect(button("다음").disabled).toBe(true);
    await press("이전");
    await press("이전");
    expect(visible(container)).toEqual(["q-5"]);
    expect(button("이전").disabled).toBe(true);
    await press("틀린 문항만");
    await press("이전");
    expect(visible(container)).toEqual(["q-4"]);
  });

  test("다 맞았으면 그 단추 대신 다 맞았다는 글이 있고, 모든 문항을 볼 수 있다", async () => {
    const container = await open(answersWith({}));
    expect(screen.getByText("모든 문항을 맞혔습니다.")).toBeDefined();
    await press("1번부터 모두 보기");
    expect(visible(container)).toEqual(["q-1"]);
    expect(screen.queryByRole("button", { name: "틀린 문항만" })).toBeNull();
    const praise = screen.getAllByText("모든 문항을 맞혔습니다.").filter((text) => text.closest("[hidden]") === null);
    expect(praise).toHaveLength(1);
    await press("다음");
    expect(visible(container)).toEqual(["q-2"]);
  });

  test("답안 표에서 맞음·틀림·답 없음이 기호와 이름으로 구분되고, 누르면 그 문항으로 간다", async () => {
    const container = await open(answersWith({ 1: 5, 7: 0 }));
    await press("1번");
    await press(/^답안 표/);
    expect(button(/^답안 표/).textContent).toBe("답안 표 78/80 맞음");
    expect(screen.getByText("맞은 문항 78개, 틀린 문항 1개, 답하지 않은 문항 1개")).toBeDefined();
    expect(cell("1번, 5번 고름, 틀림").textContent).toBe("1⑤ ×");
    expect(cell("6번, 1번 고름, 맞음").textContent).toBe("6① ○");
    expect(cell("7번, 답 없음").textContent).toBe("7–");
    expect(screen.queryByRole("button", { name: "처음부터", hidden: true })).toBeNull();
    await press("7번, 답 없음");
    expect(visible(container)).toEqual(["q-7"]);
  });
});

describe("표시가 없어야 하는 때", () => {
  test("채점 전의 HTML과 푸는 동안의 화면에는 표시가 하나도 없다", async () => {
    const page = await load("2020/1-1");
    expect(renderToString(page).replaceAll(/<[^>]*>/g, " ")).not.toMatch(GRADE_WORDS);
    const container = await act(async () => render(page).container);
    await press("시간 없이 풀기");
    fireEvent.click(radios(container, 1)[4]);
    await press("제출");
    expect(container.innerHTML).not.toMatch(GRADE_WORDS);
    expect(container.querySelectorAll("[data-grade-marks], [data-grade], input:disabled")).toHaveLength(0);
    await press("제출하기");
    await press("1번");
    expect(marks(container, 1)).toEqual(["정답", "", "", "", "내 답"]);
  });

  test("정답을 받지 못한 채 열면 점수만 있고 번호와 표시가 없다", async () => {
    await open(answersWith({ 1: 5 }));
    online = false;
    cleanup();
    const page = await load("2020/1-1");
    const container = await act(async () => render(page).container);
    expect(container.textContent).toContain("맞은 문항 39/40");
    expect(container.innerHTML).not.toMatch(GRADE_WORDS);
    expect(visible(container)).toEqual([]);
  });

  test("다시 열면 결과 화면이고, 다시 풀면 표시가 모두 사라지고 답을 고를 수 있다", async () => {
    const container = await open(answersWith({ 1: 5 }));
    const names = radios(container, 1).map((radio) => radio.getAttribute("aria-label"));
    await press("1번");
    await press("결과로 돌아가기");
    await press("다시 풀기");
    await press("시작 화면으로");
    await press("시간 없이 풀기");
    expect(container.innerHTML).not.toMatch(GRADE_WORDS);
    expect(radios(container, 1).map((radio) => radio.getAttribute("aria-label"))).toEqual(names);
    fireEvent.click(radios(container, 1)[2]);
    expect(stored().answers).toEqual({ 1: 3 });
  });

  test("다시 보는 동안 다른 탭에서 지우고 새로 시작하면, 이 탭에도 앞 풀이의 정답이 남지 않는다", async () => {
    const container = await open(answersWith({ 1: 5 }));
    await press("1번");
    window.localStorage.setItem(
      storageKey("2020/1-1"),
      JSON.stringify({ v: 2, answers: {}, current: 1, run: { state: "untimed" } }),
    );
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: storageKey("2020/1-1") })));
    expect(visible(container)).toEqual(["q-1"]);
    expect(container.innerHTML).not.toMatch(GRADE_WORDS);
    expect(radios(container, 1).some((radio) => radio.disabled || radio.checked)).toBe(false);
  });
});
