import path from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import CbtPage from "@/app/[exam]/[year]/[session]/cbt/page";
import RecordPage, * as recordPage from "@/app/[exam]/record/page";
import { freeQuestionParams } from "@/lib/exams";
import {
  DIVIDED_SESSIONS,
  EXAM_ID,
  FORBIDDEN_EXPRESSIONS,
  LOCKED_MARK,
  makeInventedRound,
  makeLockedRound,
  makeTempRoot,
  pageProps,
  removeDir,
  setExamsDir,
} from "./exams/helpers";

// 기록 쪽 `/<종목>/record`(W-5b, M-2). 회차와 정답은 지어낸 것이다: 2020년이 무료, 2016년이 이용권으로 여는 회차, 2018년이 아직 열지 않은 회차이고 정답은 ①②③④⑤가 되풀이된다.
// 셈과 저장의 꼴은 `cbt/record.test.ts`가, 과목 묶기는 `exams/subjects.test.ts`가 본다.

const DAY = 86_400_000;
/** 기기의 시간대로 2026년 1월 2일 낮. */
const START = new Date(2026, 0, 2, 12).getTime();
const NAMES = ["가", "나", "다", "라", "마"].map((name) => `지어낸 과목 ${name}`);
const FIRST = "2020년 제31회 1차 1교시";

let root = "";
let both = "";
/** `both`에 아직 열지 않은 2018년을 더한 것. */
let three = "";

beforeAll(() => {
  root = makeTempRoot("record-page");
  both = makeInventedRound(makeInventedRound(path.join(root, "both"), 2020, DIVIDED_SESSIONS));
  three = path.join(root, "three");
  for (const year of [2020, 2018]) makeInventedRound(three, year, DIVIDED_SESSIONS);
  makeInventedRound(three, 2016);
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
  setExamsDir(both);
  window.localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
  vi.stubGlobal("fetch", async () => Response.json({ answers: Array.from({ length: 80 }, (_, i) => [(i % 5) + 1]) }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setExamsDir(null);
});

const props = (exam = EXAM_ID) => pageProps({ exam });
/** 쪽을 연다. 앞에서 연 것은 그대로 둔다(탭 둘). */
const openTab = async () => render(await RecordPage(props())).container;
const open = () => {
  cleanup();
  return openTab();
};
const openCbt = async (segment = "1-1") => {
  const page = await CbtPage(pageProps({ exam: EXAM_ID, year: "2020", session: segment }));
  return act(async () => render(page).container);
};
const press = (name: string, container: HTMLElement = document.body) =>
  act(async () => void fireEvent.click(within(container).getByRole("button", { name })));
/** 푸는 화면에서 그 답으로 풀고 제출한다. */
async function solve(container: HTMLElement, answers: Record<number, number>): Promise<void> {
  await press("시간 없이 풀기", container);
  for (const [number, choice] of Object.entries(answers)) {
    fireEvent.click(container.querySelector(`input[name="q-${number}"][value="${choice}"]`) as Element);
  }
  await press("제출", container);
  await press("제출하기", container);
}

const get = (key: string) => window.localStorage.getItem(key);
const save = (place: string, ...attempts: unknown[]) =>
  window.localStorage.setItem(`cbt-log:gongin-${place}`, JSON.stringify({ v: 1, attempts }));
const base = (at: number) => ({ at, elapsed: 90_000, late: false, answers: {} as Record<number, number> });
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
/** 과목마다 맞은 수를 준 풀이. 과목마다 앞에서부터 틀렸고, 틀린 번호 가운데 짝수에는 답했다. 맞은 문항에는 모두 답이 있다. */
const graded = (at: number, ...correct: number[]) => {
  const missed = correct.flatMap((count, i) => range(i * 40 + 1, (i + 1) * 40 - count));
  const answered = range(1, correct.length * 40).filter((number) => number % 2 === 0 || !missed.includes(number));
  const answers = Object.fromEntries(answered.map((number) => [number, 1]));
  return { ...base(at), answers, result: { correct, voidUnanswered: 0, missed } };
};

const region = (name: string) => screen.queryByRole("region", { name });
const texts = (name: string) =>
  within(region(name) as HTMLElement)
    .getAllByRole("listitem")
    .map((item) => item.textContent);
/** 오답노트에 있는 묶음마다 이름과 번호. */
const note = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("[data-note]")).map((part) => [
    part.querySelector("h3")?.textContent,
    ...Array.from(part.querySelectorAll('[role="group"]')).map((group) => [
      group.closest("section")?.querySelector("h4")?.textContent,
      group.getAttribute("aria-label"),
      Array.from(group.querySelectorAll("li")).map((item) => Number.parseInt(item.textContent ?? "", 10)),
    ]),
  ]);

describe("주소와 틀", () => {
  test("종목마다 하나를 미리 만들고, 없는 종목은 404이고, 검색에 내지 않는다", async () => {
    expect(recordPage.dynamicParams).toBe(false);
    expect(recordPage.generateStaticParams()).toEqual([{ exam: EXAM_ID }]);
    await expect(RecordPage(props("nope"))).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    expect(await recordPage.generateMetadata(props("nope"))).toEqual({});
    vi.stubEnv("SITE_URL", "https://example.test");
    const metadata = await recordPage.generateMetadata(props());
    vi.unstubAllEnvs();
    expect(metadata).toMatchObject({ title: "공인중개사 학습 기록", robots: { index: false } });
    expect(metadata.alternates).toBeUndefined();
  });

  test("미리 만든 HTML: 기록이 있다고도 없다고도 하지 않고, 저장의 말과 자바스크립트가 꺼진 때의 글이 있다", async () => {
    const html = renderToString(await RecordPage(props()));
    expect(html).not.toMatch(/아직|0%|기록이 없/);
    expect(html).toContain("기록은 이 브라우저에만 있습니다. 브라우저 데이터를 지우거나 오래 들르지 않으면 사라질 수 있습니다.");
    expect(html).toMatch(/<noscript>.*자바스크립트가 꺼져 있어 기록을 볼 수 없습니다\..*<\/noscript>/);
    expect(html).not.toMatch(/서버|다른 기기|동기화|백업/);
  });

  test("잠긴 회차와 무료 회차의 문항 글이 HTML에도, 브라우저 조각에 넘기는 값에도 없다", async () => {
    setExamsDir(makeLockedRound(path.join(root, "locked")));
    const seen: string[] = [];
    const page = await RecordPage(props());
    seen.push(JSON.stringify(page), renderToString(page));
    for (const text of seen) {
      expect(text).toContain("공인중개사 학습 기록");
      expect(text).not.toContain(LOCKED_MARK);
      expect(text).not.toMatch(/"(stem|choices|answers|accepted)"/);
    }
    expect(seen[0]).toContain("2025년 제36회 1차 1교시");
  });
});

describe("비었을 때", () => {
  test("기록이 없다는 글과 무료 회차로 가는 링크만 있다", async () => {
    const container = await open();
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(["아직 기록이 없습니다"]);
    expect(screen.getByRole("link", { name: "2020년 제31회 풀러 가기" }).getAttribute("href")).toBe("/gongin/2020");
    expect(container.textContent).not.toMatch(/%|정답률|오답노트|지우기/);
    expect(screen.queryAllByRole("button")).toEqual([]);
  });

  test("채점하지 못한 풀이만 있으면 정답률과 노트가 없고, 이력에는 있다", async () => {
    save("2020-1-1", base(START));
    const container = await open();
    expect(screen.getByRole("heading", { name: "아직 채점된 기록이 없습니다" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "2020년 제31회 풀러 가기" })).toBeTruthy();
    expect(container.textContent).not.toMatch(/%|0점/);
    expect(container.querySelector("[data-note]")).toBeNull();
    expect(texts(`${FIRST} 지난 풀이`)).toEqual(["2026년 1월 2일채점하지 못함걸린 시간 1분 30초"]);
  });

  test("저장이 막힌 브라우저에서는 그렇다고 말한다", async () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("막음", "SecurityError");
    });
    const container = await open();
    expect(container.textContent).toContain("이 브라우저가 저장을 막고 있어 기록을 남기거나 볼 수 없습니다.");
    expect(container.textContent).not.toContain("아직 기록이 없습니다");
  });
});

describe("과목별 정답률", () => {
  test("마지막 풀이만 셈하고, 회차를 과목으로 묶고, 가장 낮은 하나를 말하고, 풀지 않은 과목에 0%를 적지 않는다", async () => {
    save("2020-1-1", graded(START, 40, 40), graded(START + DAY, 30, 11));
    save("2016-1-1", graded(START, 10, 20));
    save("2020-2-2", base(START));
    await open();
    expect(texts("과목별 정답률")).toEqual([
      `1차${NAMES[0]}정답률 50% 맞은 문항 40/80`,
      `1차${NAMES[1]}정답률 38.75% 맞은 문항 31/80채점된 과목 가운데 정답률이 가장 낮습니다.`,
      `2차${NAMES[2]}아직 풀지 않았습니다.`,
      `2차${NAMES[3]}아직 풀지 않았습니다.`,
      `2차${NAMES[4]}아직 채점하지 못했습니다.`,
    ]);
  });

  test("가장 낮은 값이 둘이면 말하지 않는다. 정말 0점이면 0%다", async () => {
    save("2020-1-1", graded(START, 0, 0));
    const container = await open();
    expect(texts("과목별 정답률")[0]).toBe(`1차${NAMES[0]}정답률 0% 맞은 문항 0/40`);
    expect(container.textContent).not.toContain("가장 낮습니다");
  });
});

describe("오답노트", () => {
  test("푸는 화면에서 제출한 풀이의 틀린 문항과 답하지 않은 문항이 결과 화면의 번호와 같다", async () => {
    const cbt = await openCbt();
    await solve(cbt, { 1: 1, 2: 1, 41: 2, 80: 5 });
    const shown = Array.from(cbt.querySelectorAll('[aria-labelledby="review-heading"] [role="group"]')).map((group) => [
      group.closest("section")?.querySelector("h4")?.textContent,
      group.getAttribute("aria-label"),
      Array.from(group.querySelectorAll("button")).map((button) => Number.parseInt(button.textContent ?? "", 10)),
    ]);
    const found = note(await open());
    expect(found).toEqual([[FIRST, ...shown]]);
    expect(shown[0]).toEqual([NAMES[0], "틀린 문항", [2]]);
    expect(shown[1]).toEqual([NAMES[0], "답하지 않은 문항", range(3, 40)]);
  });

  test("번호는 있는 문항 쪽으로 가는 링크이고, 이름에 회차와 교시와 번호가 있다", async () => {
    save("2020-1-1", graded(START, 0, 0));
    save("2020-2-2", graded(START, 39));
    const container = await open();
    const links = Array.from(container.querySelectorAll("[data-note] a"));
    const pages = new Set(freeQuestionParams().map(({ exam, year, session, number }) => `/${exam}/${year}/${session}/${number}`));
    expect(links).toHaveLength(81);
    for (const link of links) expect(pages).toContain(link.getAttribute("href"));
    expect(screen.getByRole("link", { name: `${FIRST} 12번` }).getAttribute("href")).toBe("/gongin/2020/1-1/12");
    expect(screen.getByRole("link", { name: "2020년 제31회 2차 2교시 1번" }).getAttribute("href")).toBe("/gongin/2020/2-2/1");
  });

  test("모두 맞혔으면 그렇다고 말한다", async () => {
    save("2020-2-2", graded(START, 40));
    const container = await open();
    expect(container.querySelector("[data-note]")?.textContent).toContain("틀린 문항이 없습니다.");
  });

  test.each([
    ["무료 회차", "2020-1-1", "/gongin/2020/1-1/cbt"],
    ["이용권으로 여는 회차", "2016-1-1", "/gongin/2016/1-1/cbt"],
    ["아직 열지 않은 회차", "2018-1-1", undefined],
  ])("번호 없는 점수(%s): 정답률과 이력에 들고, 틀린 문항이 없다고 하지 않는다", async (_, place, href) => {
    setExamsDir(three);
    save(place, { ...base(START), result: { correct: [40, 30], voidUnanswered: 0 } });
    const title = { "2020-1-1": FIRST, "2016-1-1": "2016년 제27회 1차", "2018-1-1": "2018년 제29회 1차 1교시" }[place];
    const container = await open();
    expect(texts("과목별 정답률")[1]).toContain("맞은 문항 30/40");
    expect(texts(`${title} 지난 풀이`)[0]).toContain("75점");
    const part = container.querySelector("[data-note]") as HTMLElement;
    expect(part.textContent).not.toMatch(/문항이 없습니다|번호만 보입니다/);
    expect(part.querySelector("a")?.getAttribute("href")).toBe(href);
    if (href !== undefined) expect(part.textContent).toContain("결과 화면을 열면 틀린 문항의 번호가 채워집니다.");
  });
});

describe("노트에서 빼기", () => {
  const one = () => save("2020-1-1", graded(START, 37, 39));
  const focused = () => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent;

  test("빼면 사라지고 다시 열어도 그대로이며, 정답률과 이력은 바뀌지 않는다", async () => {
    one();
    const log = get("cbt-log:gongin-2020-1-1");
    await open();
    const rates = texts("과목별 정답률");
    await press(`${FIRST} 2번 빼기`);
    const left = [[FIRST, [NAMES[0], "답하지 않은 문항", [1, 3]], [NAMES[1], "답하지 않은 문항", [41]]]];
    expect(note(document.body)).toEqual(left);
    expect(screen.getByRole("status").textContent).toBe("2번을 노트에서 뺐습니다.");
    expect(note(await open())).toEqual(left);
    expect(texts("과목별 정답률")).toEqual(rates);
    expect(get("cbt-log:gongin-2020-1-1")).toBe(log);
  });

  test("초점이 다음 문항으로, 마지막이면 교시의 제목으로 간다. 되돌리면 그 문항으로 온다", async () => {
    one();
    await open();
    await press(`${FIRST} 3번 빼기`);
    expect(focused()).toBe(`${FIRST} 41번 빼기`);
    await press(`${FIRST} 41번 빼기`);
    expect(focused()).toBe(FIRST);
    await press("되돌리기");
    expect(focused()).toBe(`${FIRST} 41번 빼기`);
    expect(screen.queryByRole("button", { name: "되돌리기" })).toBeNull();
  });

  test("모두 빼면 남은 것이 없다고 하고, 다시 연 뒤에도 모두 다시 넣을 수 있다", async () => {
    one();
    const before = note(await open());
    for (const number of [1, 2, 3, 41]) await press(`${FIRST} ${number}번 빼기`);
    expect(document.querySelector("[data-note]")?.textContent).toContain("노트에 남은 문항이 없습니다.");
    await open();
    await press("뺀 문항 4개 다시 넣기");
    expect(note(document.body)).toEqual(before);
    expect(focused()).toBe(FIRST);
  });

  test("다음 풀이에서 또 틀리면 다시 나온다", async () => {
    one();
    await open();
    await press(`${FIRST} 1번 빼기`);
    save("2020-1-1", graded(START, 37, 39), graded(START + DAY, 39, 40));
    expect(note(await open())).toEqual([[FIRST, [NAMES[0], "답하지 않은 문항", [1]]]]);
  });

  test("저장하지 못하면 뺐다고 하지 않는다", async () => {
    one();
    await open();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("가득 참", "QuotaExceededError");
    });
    await press(`${FIRST} 1번 빼기`);
    expect(screen.getByRole("status").textContent).toBe("이 브라우저에 저장하지 못해 1번을 빼지 못했습니다.");
    expect(screen.queryByRole("button", { name: "되돌리기" })).toBeNull();
    expect(screen.getByRole("button", { name: `${FIRST} 1번 빼기` })).toBeTruthy();
  });
});

describe("되돌리기와 다른 탭 (W-5c)", () => {
  const LOG = "cbt-log:gongin-2020-1-1";
  const NOTE = "cbt-note:gongin-2020-1-1";
  const changed = (...keys: string[]) =>
    act(async () => keys.forEach((key) => void window.dispatchEvent(new StorageEvent("storage", { key }))));
  const undoButton = (container: HTMLElement) => within(container).queryByRole("button", { name: "되돌리기" });
  const missing = (at: number, ...missed: number[]) => ({ ...base(at), result: { correct: [40 - missed.length, 40], voidUnanswered: 0, missed } });
  const full = () =>
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("가득 참", "QuotaExceededError");
    });

  test("새 풀이가 들어온 것을 아직 모르는 탭의 되돌리기를 눌러도 다른 탭에서 뺀 표시가 그대로다", async () => {
    save("2020-1-1", missing(START, 3, 7));
    cleanup();
    const a = await openTab();
    await press(`${FIRST} 7번 빼기`, a);
    // 다른 탭의 일. 이 탭에는 아직 알리지 않는다.
    save("2020-1-1", missing(START, 3, 7), missing(START + DAY, 3, 7));
    const note3 = JSON.stringify({ v: 1, at: START + DAY, removed: [3] });
    window.localStorage.setItem(NOTE, note3);
    const button = undoButton(a) as HTMLElement;
    button.focus();
    await act(async () => void fireEvent.click(button));
    expect(get(NOTE)).toBe(note3);
    expect(undoButton(a)).toBeNull();
    expect(a.contains(document.activeElement)).toBe(true);
    expect(within(a).getByRole("status").textContent).toBe("");
  });

  test.each([
    ["되돌리기", "되돌리기"],
    ["새 풀이에서는 맞힌 문항의 빼기", `${FIRST} 9번 빼기`],
  ])("새 풀이가 들어오면 옛 되돌리기 줄이 사라지고, 초점이 %s에 있었으면 교시의 제목으로 간다", async (_, name) => {
    save("2020-1-1", missing(START, 3, 7, 9));
    const container = await open();
    await press(`${FIRST} 7번 빼기`);
    screen.getByRole("button", { name }).focus();
    save("2020-1-1", missing(START, 3, 7, 9), missing(START + DAY, 3, 7));
    await changed(LOG);
    expect(undoButton(container)).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("");
    expect(document.activeElement?.textContent).toBe(FIRST);
  });

  test("다른 탭에서 기록을 모두 지워도 초점이 남는다", async () => {
    save("2020-1-1", missing(START, 3, 7));
    await open();
    await press(`${FIRST} 3번 빼기`);
    screen.getByRole("button", { name: "되돌리기" }).focus();
    window.localStorage.clear();
    await changed(LOG, NOTE);
    expect(document.activeElement?.textContent).toBe("아직 기록이 없습니다");
  });

  test("다른 것을 읽던 중이면 초점을 옮기지 않는다", async () => {
    save("2020-1-1", missing(START, 3, 7));
    await open();
    await press(`${FIRST} 3번 빼기`);
    const button = screen.getByRole("button", { name: "되돌리기" });
    button.focus();
    button.blur();
    save("2020-1-1", missing(START, 3, 7), missing(START + DAY, 3));
    await changed(LOG);
    expect(document.activeElement).toBe(document.body);
  });

  test("80문항 가운데 어느 것을 빼도 초점이 간 것에서 Tab 세 번 안에 되돌리기가 있다", async () => {
    save("2020-1-1", graded(START, 0, 0));
    const container = await open();
    for (const number of [2, 40, 41, 80, 79]) {
      await press(`${FIRST} ${number}번 빼기`);
      const stops = Array.from(container.querySelectorAll<HTMLElement>("a[href], button, [tabindex]"));
      const tabs = stops.slice(stops.indexOf(document.activeElement as HTMLElement) + 1).filter((stop) => stop.tabIndex >= 0);
      const at = tabs.indexOf(undoButton(container) as HTMLElement);
      expect([number, at >= 0 && at < 3]).toEqual([number, true]);
    }
  });

  test("되돌리기를 저장하지 못하면 말하고, 초점과 단추가 남아 다시 누를 수 있다", async () => {
    save("2020-1-1", missing(START, 3, 7));
    await open();
    await press(`${FIRST} 3번 빼기`);
    const button = screen.getByRole("button", { name: "되돌리기" });
    button.focus();
    const quota = full();
    await press("되돌리기");
    expect(screen.getByRole("status").textContent).toBe("이 브라우저에 저장하지 못해 3번을 되돌리지 못했습니다.");
    expect(document.activeElement).toBe(button);
    expect(screen.queryByRole("button", { name: `${FIRST} 3번 빼기` })).toBeNull();
    quota.mockRestore();
    await press("되돌리기");
    expect(document.activeElement?.getAttribute("aria-label")).toBe(`${FIRST} 3번 빼기`);
    expect(screen.getByRole("status").textContent).toBe("");
  });

  test("다시 넣기를 저장하지 못하면 말하고 초점이 그 단추에 남는다", async () => {
    save("2020-1-1", missing(START, 3, 7));
    await open();
    await press(`${FIRST} 3번 빼기`);
    const button = screen.getByRole("button", { name: "뺀 문항 1개 다시 넣기" });
    button.focus();
    full();
    await press("뺀 문항 1개 다시 넣기");
    expect(screen.getByRole("status").textContent).toBe("이 브라우저에 저장하지 못해 뺀 문항을 다시 넣지 못했습니다.");
    expect(document.activeElement).toBe(button);
  });

  test("지우지 못하면 말하고, 창이 닫히고, 기록과 단추가 남는다", async () => {
    save("2020-1-1", missing(START, 3, 7));
    await open();
    await press("기록 모두 지우기");
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new DOMException("막음", "SecurityError");
    });
    await press("모두 지우기");
    expect(screen.getByRole("status").textContent).toBe("이 브라우저에서 기록을 모두 지우지 못했습니다.");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "기록 모두 지우기" })).toBeTruthy();
    expect(note(document.body)).toEqual([[FIRST, [NAMES[0], "답하지 않은 문항", [3, 7]]]]);
  });
});

describe("이력", () => {
  test("교시마다 모든 풀이가 새것부터 있다", async () => {
    save("2020-1-1", ...range(0, 6).map((day) => graded(START + day * DAY, day, 40)));
    save("2020-2-2", { ...graded(START, 20), elapsed: null });
    await open();
    expect(texts(`${FIRST} 지난 풀이`)).toEqual(
      [6, 5, 4, 3, 2, 1, 0].map((day) => `2026년 1월 ${2 + day}일${NAMES[0]} ${day * 2.5}점${NAMES[1]} 100점걸린 시간 1분 30초`),
    );
    expect(texts("2020년 제31회 2차 2교시 지난 풀이")).toEqual([`2026년 1월 2일${NAMES[4]} 50점시간 없이 풀었습니다.`]);
  });
});

test("답하지 않은 전항 정답이 있는 풀이에만 점수 아래 짧은 글이 있다. 목록에 없는 회차도 같다", async () => {
  const withVoid = (attempt: ReturnType<typeof graded>, voidUnanswered: number) => ({
    ...attempt,
    result: { ...attempt.result, voidUnanswered },
  });
  save("2020-2-2", withVoid(graded(START, 20), 0), withVoid(graded(START + DAY, 20), 2));
  save("2016-2-1", withVoid(graded(START, 38, 40, 40), 1));
  save("1999-2-1", withVoid(graded(START, 10), 3), withVoid(graded(START - DAY, 10), 0));
  const container = await open();
  const time = "걸린 시간 1분 30초";
  expect(texts("2020년 제31회 2차 2교시 지난 풀이")).toEqual([
    `2026년 1월 3일${NAMES[4]} 50점전항 정답 2개에 답하지 않아 틀린 것으로 셈함${time}`,
    `2026년 1월 2일${NAMES[4]} 50점${time}`,
  ]);
  expect(texts("2016년 제27회 2차 지난 풀이")[0]).toContain("100점전항 정답 1개에 답하지 않아 틀린 것으로 셈함걸린");
  expect(texts("1999년 2차 1교시 지난 풀이")).toEqual([
    "2026년 1월 2일맞은 문항 10개전항 정답 3개에 답하지 않아 틀린 것으로 셈함",
    "2026년 1월 1일맞은 문항 10개",
  ]);
  expect(container.textContent?.match(/전항/g)).toHaveLength(3);
});

describe("열 수 없는 회차", () => {
  test("이용권으로 여는 회차의 번호는 이용권이 없어도 링크이고, 이용권을 요구하는 글이 없다", async () => {
    setExamsDir(three);
    save("2016-2-1", graded(START, 38, 40, 40));
    const before = JSON.stringify({ ...window.localStorage });
    const container = await open();
    const links = Array.from(container.querySelectorAll("[data-note] a"), (link) => link.getAttribute("href"));
    expect(links).toEqual(["/gongin/2016/2-1/2", "/gongin/2016/2-1/1"]);
    expect(screen.getByRole("link", { name: "2016년 제27회 2차 2번" })).toBeTruthy();
    expect(texts("과목별 정답률")[2]).toContain("정답률 95%");
    expect(texts("2016년 제27회 2차 지난 풀이")[0]).toContain(`${NAMES[2]} 95점`);
    expect(container.textContent).not.toMatch(/이용권|열 수 없는/);
    expect(JSON.stringify({ ...window.localStorage })).toBe(before);
  });

  test("아직 열지 않은 회차는 점수가 보이고 번호는 링크가 아니다. 저장 값은 그대로다", async () => {
    setExamsDir(three);
    save("2018-2-1", graded(START, 38, 40));
    const before = JSON.stringify({ ...window.localStorage });
    const container = await open();
    const part = container.querySelector("[data-note]") as HTMLElement;
    expect(note(container)).toEqual([["2018년 제29회 2차 1교시", [NAMES[2], "틀린 문항", [2]], [NAMES[2], "답하지 않은 문항", [1]]]]);
    expect(part.querySelectorAll("a")).toHaveLength(0);
    expect(part.textContent).toContain("지금은 문항을 열 수 없는 회차라 번호만 보입니다.");
    expect(texts("2018년 제29회 2차 1교시 지난 풀이")[0]).toContain(`${NAMES[2]} 95점`);
    expect(container.textContent).not.toContain("이용권");
    expect(container.innerHTML).not.toMatch(/\/gongin\/2018/);
    expect(JSON.stringify({ ...window.localStorage })).toBe(before);
  });

  test("목록에 없는 회차는 푼 때와 맞은 수의 합만 보이고 정답률에 들지 않는다", async () => {
    save("1999-2-1", graded(START, 10, 20));
    const container = await open();
    expect(texts("1999년 2차 1교시 지난 풀이")).toEqual(["2026년 1월 2일맞은 문항 30개"]);
    expect(texts("과목별 정답률").every((text) => text?.includes("아직 풀지 않았습니다."))).toBe(true);
    expect(container.innerHTML).not.toContain("/gongin/1999");
    expect(get("cbt-log:gongin-1999-2-1")).not.toBeNull();
  });
});

describe("지우기", () => {
  test("확인을 받고 지운다. 푸는 중인 답은 남는다고 말하고 남는다. 푸는 화면을 열어도 되살아나지 않는다", async () => {
    await solve(await openCbt(), { 1: 1 });
    const solving = JSON.stringify({ v: 2, answers: { 1: 3 }, current: 1, run: { state: "untimed" } });
    window.localStorage.setItem("cbt:gongin-2020-2-1", solving);
    await open();
    await press(`${FIRST} 2번 빼기`);
    const before = JSON.stringify({ ...window.localStorage });
    await press("기록 모두 지우기");
    expect(screen.getByRole("dialog").textContent).toMatch(/되돌릴 수 없습니다\. 푸는 중인 답은 지우지 않고 남깁니다\./);
    await press("돌아가기");
    expect(JSON.stringify({ ...window.localStorage })).toBe(before);

    await press("기록 모두 지우기");
    await press("모두 지우기");
    expect({ ...window.localStorage }).toEqual({ "cbt:gongin-2020-2-1": solving });
    expect(document.activeElement?.textContent).toBe("아직 기록이 없습니다");
    expect(screen.getByRole("status").textContent).toBe("");
    cleanup();
    await openCbt();
    expect(screen.getByRole("button", { name: "시간 없이 풀기" })).toBeTruthy();
    expect({ ...window.localStorage }).toEqual({ "cbt:gongin-2020-2-1": solving });
  });
});

test("다른 탭에서 제출하면 새로 고치지 않아도 바뀐다", async () => {
  cleanup();
  const record = await openTab();
  expect(record.textContent).toContain("아직 기록이 없습니다");
  await solve(await openCbt(), { 1: 1 });
  await act(async () => void window.dispatchEvent(new StorageEvent("storage", { key: "cbt-log:gongin-2020-1-1" })));
  expect(record.textContent).toContain("맞은 문항 1/40");
});

test("쓰면 안 되는 표현이 없고, 채점이 공단의 것이 아니라고 말한다", async () => {
  save("2020-1-1", graded(START, 10, 20));
  const container = await open();
  expect(container.textContent).not.toMatch(FORBIDDEN_EXPRESSIONS);
  expect(container.textContent).toContain("한국산업인력공단의 공식 채점이 아닙니다.");
});
