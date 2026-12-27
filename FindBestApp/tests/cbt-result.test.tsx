import path from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import CbtPage from "@/app/[exam]/[year]/[session]/cbt/page";
import {
  DIVIDED_SESSIONS,
  EXAM_ID,
  FORBIDDEN_EXPRESSIONS,
  makeInventedRound,
  makeTempRoot,
  pageProps,
  removeDir,
  setExamsDir,
} from "./exams/helpers";

// 결과 화면(W-3a). 회차와 정답은 모두 지어낸 것이다: 정답은 1번부터 ①②③④⑤가 되풀이된다.
// `divided`는 2차가 두 교시(80·40문항)이고, `undivided`는 2차가 한 교시(120문항)다.

const YEARS = { divided: "2020", undivided: "2016" };
const COUNTS: Record<string, number> = { "2020/1-1": 80, "2020/2-1": 80, "2020/2-2": 40, "2016/1-1": 80, "2016/2-1": 120 };
const AT = Date.UTC(2026, 0, 2, 3);
const VOID = [1, 2, 3, 4, 5];
const NOT_GRADED = "정답을 받지 못해 채점하지 못했습니다.";

let root = "";
let requests: string[] = [];
/** 정답을 달라는 요청에 줄 답. null이면 지어낸 정답을 준다. */
let respond: ((url: string) => Promise<Response>) | null = null;

const keyOf = (place: string) => Array.from({ length: COUNTS[place] }, (_, i) => [(i % 5) + 1]);

beforeAll(() => {
  root = makeTempRoot("cbt-result");
  makeInventedRound(path.join(root, "divided"), 2020, DIVIDED_SESSIONS);
  makeInventedRound(path.join(root, "undivided"), 2016);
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
  requests = [];
  respond = null;
  vi.stubGlobal("fetch", async (url: string) => {
    requests.push(url);
    const place = /^\/gongin\/(.+)\/answers\.json$/.exec(url)?.[1] ?? "";
    return respond === null ? Response.json({ answers: keyOf(place) }) : respond(url);
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setExamsDir(null);
});

type Shape = keyof typeof YEARS;
const storageKey = (segment: string, shape: Shape = "divided") => `cbt:gongin-${YEARS[shape]}-${segment}`;
const stored = (segment: string, shape?: Shape) =>
  JSON.parse(window.localStorage.getItem(storageKey(segment, shape)) ?? "null");

/** 그 교시의 정답대로 과목마다 앞에서 `correct`개씩 고른 답. */
function answersFor(...correct: number[]): Record<number, number> {
  return Object.fromEntries(
    correct.flatMap((count, subject) =>
      Array.from({ length: count }, (_, i) => subject * 40 + i + 1).map((number) => [number, ((number - 1) % 5) + 1]),
    ),
  );
}

/** 제출해 둔 풀이를 저장한다. 채점 결과가 없는 앞 판의 꼴이다. */
function submitted(segment: string, answers: Record<number, number>, shape?: Shape, run = {}): void {
  const value = { v: 2, answers, current: 1, run: { state: "submitted", at: AT, elapsed: 1000, late: false, ...run } };
  window.localStorage.setItem(storageKey(segment, shape), JSON.stringify(value));
}

/** 푸는 화면을 열고 정답이 올 때까지 기다린다. */
async function open(segment: string, shape: Shape = "divided"): Promise<HTMLElement> {
  cleanup();
  setExamsDir(path.join(root, shape));
  const page = await CbtPage(pageProps({ exam: EXAM_ID, year: YEARS[shape], session: segment }));
  return act(async () => render(page).container);
}

const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const panel = (container: HTMLElement) => container.querySelector<HTMLElement>("[data-panel]")?.textContent ?? "";
const subjectTexts = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("[data-panel] li"), (item) => item.textContent);
const judgement = () => screen.getByRole("region", { name: /차 합격 기준$/ }).textContent ?? "";

describe("정답을 받는 때", () => {
  test("확인을 누르기 전에는 받지 않고, 누르면 한 번 받아 채점하고 초점이 결과 제목으로 간다", async () => {
    const container = await open("1-1");
    await press("시간 재고 풀기");
    fireEvent.click(container.querySelector('input[name="q-1"][value="1"]') as Element);
    await press("제출");
    expect(requests).toEqual([]);
    await press("제출하기");
    expect(requests).toEqual(["/gongin/2020/1-1/answers.json"]);
    expect(document.activeElement?.textContent).toBe("채점 결과");
    expect(subjectTexts(container)[0]).toBe("지어낸 과목 가2.5점 과락(40점 미만)맞은 문항 1/40, 정답률 2.5%");
    expect(container.querySelector("[data-panel] [role=status]")?.textContent).toBe("채점했습니다.");
  });

  test("다시 열면 정답을 다시 받아 셈한다. 저장된 점수가 달라졌으면 고쳐 적는다", async () => {
    submitted("1-1", answersFor(40, 20), "divided", { result: { correct: [1, 1], voidUnanswered: 0 } });
    const container = await open("1-1");
    expect(requests).toHaveLength(1);
    expect(subjectTexts(container)[0]).toContain("100점");
    expect(stored("1-1").run.result).toEqual({ correct: [40, 20], voidUnanswered: 0 });
  });
});

describe("받지 못한 때", () => {
  const FAILURES: [string, () => Promise<Response>][] = [
    ["요청 실패", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["404에 HTML", async () => new Response("<!DOCTYPE html><p>없는 주소</p>", { status: 404 })],
    ["404에 정답 꼴의 JSON", async () => Response.json({ answers: keyOf("2020/1-1") }, { status: 404 })],
    ["200인데 JSON이 아님", async () => new Response("<!DOCTYPE html>", { status: 200 })],
    ["정답 수가 다름", async () => Response.json({ answers: keyOf("2020/2-2") })],
  ];

  test.each(FAILURES)("%s: 0점으로 치지 않고 알린다. 답이 남아 있고 다시 채점할 수 있다", async (_, failure) => {
    respond = failure;
    submitted("1-1", answersFor(40, 40));
    const container = await open("1-1");
    expect(panel(container)).toContain(NOT_GRADED);
    expect(panel(container)).toContain("답한 문항 80개");
    expect(panel(container)).not.toMatch(/\d점|과락|합격/);
    expect(stored("1-1").run).toEqual({ state: "submitted", at: AT, elapsed: 1000, late: false });
    respond = null;
    await press("다시 채점");
    expect(document.activeElement?.textContent).toBe("채점 결과");
    expect(panel(container)).not.toContain(NOT_GRADED);
    expect(judgement()).toContain("합격 기준을 넘었습니다.");
    expect(stored("1-1").answers).toEqual(answersFor(40, 40));
  });

  test("채점한 적이 있으면 저장된 점수를 보인다", async () => {
    submitted("1-1", answersFor(24, 24));
    const graded = subjectTexts(await open("1-1"));
    respond = FAILURES[0][1];
    const container = await open("1-1");
    expect(subjectTexts(container)).toEqual(graded);
    expect(panel(container)).toContain("지난번에 채점한 점수");
    expect(panel(container)).not.toContain(NOT_GRADED);
  });

  test("늦게 온 정답이, 그 사이 새로 시작한 풀이를 건드리지 않는다", async () => {
    let arrive: (response: Response) => void = () => {};
    respond = () => new Promise((resolve) => (arrive = resolve));
    submitted("1-1", answersFor(40, 40));
    const container = await open("1-1");
    expect(panel(container)).toContain("채점하는 중입니다.");
    await press("다시 풀기");
    await press("시작 화면으로");
    await press("시간 없이 풀기");
    await act(async () => arrive(Response.json({ answers: keyOf("2020/1-1") })));
    expect(stored("1-1")).toMatchObject({ answers: {}, run: { state: "untimed" } });
  });
});

describe("결과 화면", () => {
  test("모두 맞으면 두 과목 100점이고 기준을 넘었다", async () => {
    submitted("1-1", answersFor(40, 40));
    expect(subjectTexts(await open("1-1"))).toEqual([
      "지어낸 과목 가100점 과락 아님맞은 문항 40/40, 정답률 100%",
      "지어낸 과목 나100점 과락 아님맞은 문항 40/40, 정답률 100%",
    ]);
    expect(judgement()).toContain("합격 기준을 넘었습니다.1차 2과목 평균 100점");
    expect(judgement()).toContain("과목마다 100점 만점에 40점 이상, 전 과목 평균 60점 이상");
  });

  test("한 문항이라도 답했으면 푼 과목이다: 하나를 틀리게 고른 과목은 0점이고 판정에 든다", async () => {
    submitted("1-1", { ...answersFor(30), 41: 5 });
    const [first, second] = subjectTexts(await open("1-1"));
    expect(first).toContain("75점 과락 아님");
    expect(second).toContain("0점 과락(40점 미만)");
    expect(judgement()).toContain("합격 기준을 넘지 못했습니다.1차 2과목 평균 37.5점과락 과목: 지어낸 과목 나");
  });

  test.each([
    [{ elapsed: 90_000 }, "걸린 시간 1분 30초"],
    [{ elapsed: 6_000_000, late: true }, "걸린 시간 100분. 시험 시간이 끝난 뒤에 제출해"],
    [{ elapsed: null }, "시간 없이 풀었습니다."],
  ])("걸린 시간을 적는다: %j", async (run, text) => {
    submitted("1-1", {}, "divided", run);
    expect(panel(await open("1-1"))).toContain(text);
  });

  test("전항 정답에 답하지 않은 결과에만 틀린 것으로 셈했다고 적는다", async () => {
    const note = "전항 정답인 문항 1개에 답하지 않아 틀린 것으로 셈했습니다. 실제 채점과 다를 수 있습니다.";
    respond = async () => Response.json({ answers: keyOf("2020/1-1").map((key, i) => (i === 0 ? VOID : key)) });
    submitted("1-1", {});
    expect(panel(await open("1-1"))).toContain(note);
    submitted("1-1", { 1: 5 });
    const answered = await open("1-1");
    expect(subjectTexts(answered)[0]).toContain("맞은 문항 1/40");
    expect(panel(answered)).not.toContain("전항");
    respond = null;
    submitted("1-1", {});
    expect(panel(await open("1-1"))).not.toContain("전항");
  });

  test("공단의 공식 채점이 아니라는 말과 정답의 출처가 있고, 쓰면 안 되는 표현이 없다", async () => {
    submitted("2-2", {});
    const container = await open("2-2");
    expect(panel(container)).toContain("한국산업인력공단의 공식 채점 결과가 아닙니다.");
    expect(panel(container)).toContain("정답의 출처: 2020년 제31회 공인중개사 최종정답, 한국산업인력공단 큐넷(q-net.or.kr)");
    const section = within(container.querySelector("[data-panel]") as HTMLElement);
    expect(section.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/gongin/2020/2-1/cbt",
      "/gongin/record",
      "https://www.q-net.or.kr/",
    ]);
    expect((container.querySelector("[data-panel]")?.innerHTML ?? "").replaceAll(/<[^>]*>/g, " ")).not.toMatch(
      FORBIDDEN_EXPRESSIONS,
    );
  });
});

describe("2차의 판정", () => {
  const VOID_RULE = "1차에 합격하지 못하면 2차는 무효입니다. 여기의 판정에는 넣지 않았습니다.";

  test("한 교시만 채점하면 과목 점수만 있고, 두 교시를 채점하면 두 화면의 평균과 판정이 같다", async () => {
    submitted("2-1", answersFor(24, 24));
    const first = await open("2-1");
    expect(subjectTexts(first)).toHaveLength(2);
    expect(judgement()).toContain("2차의 합격 기준은 2교시까지 풀어야 볼 수 있습니다.");
    expect(judgement()).not.toMatch(/넘었|넘지|평균 60점(?! 이상)/);
    submitted("2-2", answersFor(24));
    expect(subjectTexts(await open("2-2"))).toHaveLength(1);
    const second = judgement();
    expect(second).toContain("합격 기준을 넘었습니다.2차 3과목 평균 60점");
    await open("2-1");
    expect(judgement()).toBe(second);
  });

  test("2교시만 채점해도 판정하지 않는다", async () => {
    submitted("2-2", answersFor(40));
    await open("2-2");
    expect(judgement()).toContain("2차의 합격 기준은 1교시도 풀어야 볼 수 있습니다.");
  });

  test("다른 교시에서 전항 정답에 답하지 않았으면 판정 옆에 어느 교시의 것인지 적고, 교시마다 한 번만 적는다", async () => {
    const note = (count: number) => `전항 정답인 문항 ${count}개에 답하지 않아 틀린 것으로 셈했습니다. 실제 채점과 다를 수 있습니다.`;
    const times = (container: HTMLElement) => panel(container).match(/전항/g)?.length ?? 0;
    // 1교시는 1번과 2번, 2교시는 1번이 전항 정답이다.
    respond = async (url) => {
      const place = url.includes("/2-1/") ? "2020/2-1" : "2020/2-2";
      return Response.json({ answers: keyOf(place).map((key, i) => (i < (place === "2020/2-1" ? 2 : 1) ? VOID : key)) });
    };
    // 다른 교시를 풀지 않아 판정이 없으면 지금 보는 교시의 글뿐이다.
    submitted("2-2", {});
    let container = await open("2-2");
    expect([times(container), panel(container).includes(note(1))]).toEqual([1, true]);
    expect(judgement()).not.toContain("전항");

    submitted("2-1", answersFor(40, 40));
    container = await open("2-1");
    expect(judgement()).toContain(`과락 과목: 지어낸 과목 마2교시에서 ${note(1)}`);
    expect(times(container)).toBe(1);
    container = await open("2-2");
    expect(judgement()).not.toContain("전항");
    expect(times(container)).toBe(1);

    submitted("2-1", {});
    container = await open("2-1");
    expect(judgement()).toContain(`2교시에서 ${note(1)}`);
    expect(panel(container)).toContain(note(2));
    expect(times(container)).toBe(2);
    container = await open("2-2");
    expect(judgement()).toContain(`1교시에서 ${note(2)}`);
    expect(times(container)).toBe(2);

    submitted("2-2", { 1: 3 });
    await open("2-2");
    submitted("2-1", { 1: 4, 2: 5, 41: 1 });
    container = await open("2-1");
    expect(judgement()).toContain("합격 기준을 넘지 못했습니다.");
    expect(times(container)).toBe(0);
  });

  test("다른 교시를 제출만 하고 채점하지 못했으면 그렇다고 적는다", async () => {
    submitted("2-1", answersFor(40, 40));
    submitted("2-2", answersFor(40));
    await open("2-1");
    expect(judgement()).toContain("제출한 2교시가 아직 채점되지 않아 2차의 합격 기준을 볼 수 없습니다.");
  });

  test("다른 탭에서 채점하면 이 탭의 판정도 바뀐다", async () => {
    submitted("2-1", answersFor(40, 40));
    await open("2-1");
    submitted("2-2", answersFor(15), "divided", { result: { correct: [15], voidUnanswered: 0 } });
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: storageKey("2-2") })));
    expect(judgement()).toContain("합격 기준을 넘지 못했습니다.2차 3과목 평균 79.17점과락 과목: 지어낸 과목 마");
  });

  test("1차에 떨어지면 무효라는 말은 2차에만 있고, 1차의 결과가 판정을 바꾸지 않는다", async () => {
    submitted("2-1", answersFor(40, 40));
    await open("2-1");
    submitted("2-2", answersFor(40));
    expect(panel(await open("2-2"))).toContain(VOID_RULE);
    const before = judgement();
    submitted("1-1", {});
    expect(panel(await open("1-1"))).not.toContain("무효");
    expect(judgement()).toContain("넘지 못했습니다");
    expect(panel(await open("2-2"))).toContain(VOID_RULE);
    expect(judgement()).toBe(before);
    expect(before).toContain("넘었습니다");
  });

  test("2차가 한 교시뿐인 해에는 그것만으로 판정하고 교시라는 말이 없다", async () => {
    submitted("2-1", answersFor(24, 24, 24), "undivided");
    const container = await open("2-1", "undivided");
    expect(subjectTexts(container)).toEqual(
      ["다", "라", "마"].map((name) => `지어낸 과목 ${name}60점 과락 아님맞은 문항 24/40, 정답률 60%`),
    );
    expect(judgement()).toContain("합격 기준을 넘었습니다.2차 3과목 평균 60점");
    expect(container.textContent).not.toMatch(/\d교시/);
  });
});

/** 다음에 풀 교시로 가는 링크(W-17): 글, 주소, 바로 앞의 글, 바로 뒤의 것. */
const nextLinks = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('[data-panel] a[href$="/cbt"]'), (link) => ({
    text: link.textContent,
    href: link.getAttribute("href"),
    after: link.previousElementSibling?.textContent,
    before: link.nextElementSibling?.textContent,
  }));
const RECORD = "학습 기록과 오답노트";

describe("다음 교시로 가는 링크", () => {
  test("합격 기준을 보려면 풀어야 하는 교시가 있으면 그 문장 바로 뒤에 있고, 하나뿐이다", async () => {
    submitted("2-1", answersFor(24, 24));
    expect(nextLinks(await open("2-1"))).toMatchObject([
      { text: "2차 2교시 풀기", href: "/gongin/2020/2-2/cbt", after: "2차의 합격 기준은 2교시까지 풀어야 볼 수 있습니다." },
    ]);
    window.localStorage.clear();
    submitted("2-2", answersFor(24));
    expect(nextLinks(await open("2-2"))).toMatchObject([
      { text: "2차 1교시 풀기", href: "/gongin/2020/2-1/cbt", after: "2차의 합격 기준은 1교시도 풀어야 볼 수 있습니다." },
    ]);
  });

  test("제출했지만 채점하지 못한 교시면 다시 열라는 문장 바로 뒤에 있다", async () => {
    submitted("2-1", answersFor(40, 40));
    submitted("2-2", answersFor(40));
    const links = nextLinks(await open("2-1"));
    expect(links).toMatchObject([{ text: "2차 2교시 풀기", href: "/gongin/2020/2-2/cbt" }]);
    expect(links[0].after).toMatch(/^제출한 2교시가 아직 채점되지 않아 .*다시 열면 채점합니다\.$/);
  });

  test.each([
    ["판정이 있는 때", answersFor(40, 40)],
    ["풀지 않은 과목이 있어 판정이 없는 때", answersFor(40)],
  ])("1차를 채점하면 그 회차의 다음 교시로 가는 링크가 기록 쪽으로 가는 링크 바로 앞에 있다: %s", async (_name, answers) => {
    submitted("1-1", answers);
    expect(nextLinks(await open("1-1"))).toMatchObject([{ text: "2차 1교시 풀기", href: "/gongin/2020/2-1/cbt", before: RECORD }]);
  });

  test("이미 제출한 교시는 건너뛴다. 뒤에 남은 교시가 없으면 링크가 없다", async () => {
    submitted("1-1", answersFor(40, 40));
    submitted("2-1", {});
    expect(nextLinks(await open("1-1"))).toMatchObject([{ text: "2차 2교시 풀기", href: "/gongin/2020/2-2/cbt", before: RECORD }]);
    submitted("2-2", {});
    expect(nextLinks(await open("1-1"))).toEqual([]);
    // 2차를 다 채점하고 1차만 남았다. 앞의 교시로는 잇지 않는다.
    await open("2-1");
    window.localStorage.removeItem(storageKey("1-1"));
    expect(nextLinks(await open("2-2"))).toEqual([]);
    expect(judgement()).toContain("넘지 못했습니다");
  });

  test("시작만 했거나 저장이 깨진 교시는 제출하지 않은 것이다", async () => {
    submitted("1-1", {});
    window.localStorage.setItem(storageKey("2-1"), JSON.stringify({ v: 2, answers: {}, current: 1, run: { state: "untimed" } }));
    expect(nextLinks(await open("1-1"))).toMatchObject([{ href: "/gongin/2020/2-1/cbt" }]);
    window.localStorage.setItem(storageKey("2-1"), "{");
    expect(nextLinks(await open("1-1"))).toMatchObject([{ href: "/gongin/2020/2-1/cbt" }]);
  });

  test("다른 탭에서 그 교시를 제출하면 링크도 따라 바뀐다", async () => {
    submitted("1-1", answersFor(40, 40));
    const container = await open("1-1");
    submitted("2-1", {});
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: storageKey("2-1") })));
    expect(nextLinks(container)).toMatchObject([{ href: "/gongin/2020/2-2/cbt" }]);
  });

  test("교시 이름을 쓰지 않는 해에는 `2차 풀기`이고 교시라는 말이 없다", async () => {
    submitted("1-1", answersFor(40, 40), "undivided");
    const container = await open("1-1", "undivided");
    expect(nextLinks(container)).toMatchObject([{ text: "2차 풀기", href: "/gongin/2016/2-1/cbt", before: RECORD }]);
    expect(container.textContent).not.toMatch(/\d교시/);
  });

  test("채점하는 동안에는 없고, 채점하지 못했으면 다음 교시로 가는 링크 하나가 있다", async () => {
    let fail: (reason: Error) => void = () => {};
    respond = () => new Promise((_, reject) => (fail = reject));
    submitted("2-1", answersFor(40, 40));
    const container = await open("2-1");
    expect(nextLinks(container)).toEqual([]);
    await act(async () => fail(new TypeError("Failed to fetch")));
    expect(panel(container)).toContain(NOT_GRADED);
    expect(nextLinks(container)).toMatchObject([{ text: "2차 2교시 풀기", href: "/gongin/2020/2-2/cbt", before: RECORD }]);
  });

  test("전에 채점한 풀이를 다시 열면 정답을 다시 받는 동안에도 있다", async () => {
    submitted("1-1", answersFor(40, 40));
    await open("1-1");
    respond = () => new Promise(() => {});
    const container = await open("1-1");
    expect(container.querySelector("[data-panel] [role=status]")?.textContent).toBe("");
    expect(nextLinks(container)).toMatchObject([{ href: "/gongin/2020/2-1/cbt", before: RECORD }]);
  });

  test("저장이 막힌 브라우저에서는 풀면 판정을 볼 수 있다는 자리가 아니라 기록 쪽 앞에 있다", async () => {
    blockStorage();
    const container = await open("2-1");
    await press("시간 없이 풀기");
    await press("제출");
    await press("제출하기");
    expect(nextLinks(container)).toMatchObject([{ href: "/gongin/2020/2-2/cbt", before: RECORD }]);
  });
});

function blockStorage(): void {
  vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
    throw new DOMException("막음", "SecurityError");
  });
}

test("저장이 막힌 브라우저에서는 다른 교시를 풀면 판정을 볼 수 있다고 말하지 않는다", async () => {
  blockStorage();
  await open("2-1");
  await press("시간 없이 풀기");
  await press("제출");
  await press("제출하기");
  expect(judgement()).toContain("결과가 저장되지 않아 다른 교시의 점수와 함께 보는 2차의 합격 기준을 볼 수 없습니다.");
  expect(judgement()).not.toMatch(/풀어야|다시 열면/);
});

test("저장이 막힌 브라우저에서도 채점한다", async () => {
  blockStorage();
  const container = await open("1-1");
  await press("시간 없이 풀기");
  fireEvent.click(container.querySelector('input[name="q-2"][value="2"]') as Element);
  await press("제출");
  await press("제출하기");
  expect(subjectTexts(container)[0]).toContain("맞은 문항 1/40");
});
