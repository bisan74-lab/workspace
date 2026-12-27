import path from "node:path";
import { act, cleanup, fireEvent, render, within } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import CbtPage from "@/app/[exam]/[year]/[session]/cbt/page";
import QuestionPage from "@/app/[exam]/[year]/[session]/[number]/page";
import RecordPage from "@/app/[exam]/record/page";
import LockedQuestionPage from "@/app/pass/[exam]/[year]/[session]/[number]/page";
import { signPass } from "@/lib/entitlement";
import { DIVIDED_SESSIONS, EXAM_ID, makeInventedRound, makeTempRoot, pageProps, removeDir, setExamsDir } from "./exams/helpers";

// 문항 쪽이 채점한 자리에서 다음 문항으로 잇는 일과 오답노트(W-15). 회차와 정답은 지어낸 것이다:
// 2020년이 무료, 2016년이 이용권으로 여는 회차이고 정답은 ①②③④⑤가 되풀이된다. 셈은 `cbt/record.test.ts`가 본다.

const request = vi.hoisted(() => ({ pass: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "pass" && request.pass !== undefined ? { name, value: request.pass } : undefined),
  }),
}));

const SECRET = "가짜 열쇠 ".repeat(4);
const LOG = "cbt-log:gongin-2020-1-1";
const NOTE = "cbt-note:gongin-2020-1-1";
const AT = 1_000;

let root = "";
let both = "";

beforeAll(() => {
  root = makeTempRoot("question-note");
  both = makeInventedRound(makeInventedRound(path.join(root, "both"), 2020, DIVIDED_SESSIONS));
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
  vi.stubEnv("PASS_SECRET", SECRET);
  vi.stubGlobal("fetch", async () => Response.json({ answers: Array.from({ length: 80 }, (_, i) => [(i % 5) + 1]) }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  request.pass = undefined;
  setExamsDir(null);
});

const right = (number: number) => ((number - 1) % 5) + 1;
const wrong = (number: number) => (number % 5) + 1;
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const get = (key: string) => window.localStorage.getItem(key);

const page = (number: number, segment = "1-1") =>
  QuestionPage(pageProps({ exam: EXAM_ID, year: "2020", session: segment, number: String(number) }));
/** 문항 쪽을 연다. 앞에서 연 것은 그대로 둔다(탭 둘). */
const open = async (number: number, segment?: string) => render(await page(number, segment)).container;
const press = (container: HTMLElement, name: string) => fireEvent.click(within(container).getByRole("button", { name }));
const grade = (container: HTMLElement, choice = 1) => {
  fireEvent.click(container.querySelector(`input[value="${choice}"]`) as Element);
  press(container, "채점");
};
const result = (container: HTMLElement) => container.querySelector<HTMLElement>("[data-grade]");
/** 결과 글 바로 다음의 링크. 채점하기 전에는 null이다. */
const onward = (container: HTMLElement) => {
  const link = result(container)?.nextElementSibling;
  return link?.tagName === "A" ? [link.textContent, link.getAttribute("href")] : null;
};
const noteText = (container: HTMLElement) => container.querySelector("[data-noted]")?.textContent ?? null;

/** 그 답으로 채점한 풀이. 답이 없는 번호는 답하지 않은 것이다. */
const attempt = (at: number, answers: Record<number, number>) => {
  const missed = range(1, 80).filter((number) => answers[number] !== right(number));
  const correct = [0, 40].map((before) => 40 - missed.filter((number) => number > before && number <= before + 40).length);
  return { at, elapsed: null, late: false, answers, result: { correct, voidUnanswered: 0, missed } };
};
/** 준 번호만 틀리고 나머지는 모두 맞은 답. */
const allBut = (...numbers: number[]) =>
  Object.fromEntries(range(1, 80).map((number) => [number, numbers.includes(number) ? wrong(number) : right(number)]));
const saveLog = (...attempts: unknown[]) => window.localStorage.setItem(LOG, JSON.stringify({ v: 1, attempts }));
const saveNote = (...removed: number[]) => window.localStorage.setItem(NOTE, JSON.stringify({ v: 2, marks: [{ at: AT, removed }] }));
/** 다른 탭이 저장을 바꾼 것을 알린다. */
const storageChanged = () => act(() => void window.dispatchEvent(new StorageEvent("storage")));

describe("채점한 자리에서 다음 문항으로", () => {
  test("노트가 없으면 결과 바로 다음의 링크가 번호의 다음 문항으로 간다. 채점하기 전에는 없다", async () => {
    const container = await open(12);
    const nav = () => container.querySelector('nav[aria-label="문항 이동"]')?.innerHTML;
    const before = nav();
    const links = () => Array.from(container.querySelectorAll("a"), (link) => link.getAttribute("href"));
    expect(links().filter((href) => href === "/gongin/2020/1-1/13")).toHaveLength(1);
    grade(container);
    expect(onward(container)).toEqual(["다음 문항 13번 →", "/gongin/2020/1-1/13"]);
    expect(nav()).toBe(before);
    expect(container.textContent).not.toContain("노트");
    press(container, "다시 풀기");
    expect(links().filter((href) => href === "/gongin/2020/1-1/13")).toHaveLength(1);
  });

  test.each([["1-1", 80, "1차 1교시 풀기 →"], ["2-2", 40, "2차 2교시 풀기 →"]])(
    "%s의 마지막 문항 %i번에서는 그 교시의 푸는 화면으로 간다",
    async (segment, number, text) => {
      const container = await open(number, segment);
      grade(container);
      expect(onward(container)).toEqual([text, `/gongin/2020/${segment}/cbt`]);
    },
  );
});

describe("오답노트를 잇는다", () => {
  test("푸는 화면에서 12·17·31번만 틀리면 12 → 17 → 31 → 기록 쪽이다. 노트에 없는 13번은 14번으로 간다", async () => {
    window.localStorage.setItem(
      "cbt:gongin-2020-1-1",
      JSON.stringify({ v: 2, answers: allBut(12, 17, 31), current: 80, run: { state: "untimed" } }),
    );
    const cbt = await act(async () =>
      render(await CbtPage(pageProps({ exam: EXAM_ID, year: "2020", session: "1-1" }))).container,
    );
    press(cbt, "제출");
    await act(async () => press(cbt, "제출하기"));
    cleanup();

    const seen: unknown[] = [];
    for (const number of [12, 17, 31, 13]) {
      const container = await open(number);
      const before = noteText(container);
      grade(container);
      seen.push([number, before, noteText(container), ...(onward(container) ?? [])]);
      cleanup();
    }
    const text = "오답노트에 있는 문항입니다.이 교시에 3문항 남았습니다.";
    expect(seen).toEqual([
      [12, text, text, "노트의 다음 문항 17번 →", "/gongin/2020/1-1/17"],
      [17, text, text, "노트의 다음 문항 31번 →", "/gongin/2020/1-1/31"],
      [31, text, text, "오답노트로 가기 →", "/gongin/record"],
      [13, null, null, "다음 문항 14번 →", "/gongin/2020/1-1/14"],
    ]);
  });

  test("답하지 않은 문항도 번호의 차례에 들고, 과목을 넘어 잇는다. 과목마다 기준 풀이가 달라도 그렇다", async () => {
    const answers: Record<number, number> = allBut(39);
    delete answers[20];
    const second = Object.fromEntries(Object.entries(allBut(42)).filter(([number]) => Number(number) > 40));
    saveLog(attempt(AT, answers), attempt(AT + 1, second));
    const seen: unknown[] = [];
    for (const number of [20, 39, 42]) {
      const container = await open(number);
      grade(container);
      seen.push(onward(container)?.[1], noteText(container)?.includes("3문항"));
      cleanup();
    }
    expect(seen).toEqual(["/gongin/2020/1-1/39", true, "/gongin/2020/1-1/42", true, "/gongin/record", true]);
  });

  test("뺀 문항은 건너뛰고 남은 수에도 들지 않는다. 그 문항의 쪽에는 노트의 글이 없다", async () => {
    saveLog(attempt(AT, allBut(12, 17, 31)));
    saveNote(17);
    const container = await open(12);
    grade(container);
    expect(onward(container)?.[1]).toBe("/gongin/2020/1-1/31");
    expect(noteText(container)).toContain("이 교시에 2문항 남았습니다.");
    cleanup();
    const removed = await open(17);
    grade(removed);
    expect(onward(removed)?.[1]).toBe("/gongin/2020/1-1/18");
    expect(removed.textContent).not.toContain("노트");
  });

  test("2교시의 문항 쪽은 2교시의 노트를 읽고 거기에 적는다. 1교시의 노트가 있어도 그렇다", async () => {
    const [first, second] = ["cbt-log:gongin-2020-2-1", "cbt-log:gongin-2020-2-2"];
    saveLog(attempt(AT, allBut(12, 17)));
    window.localStorage.setItem(first, get(LOG) as string);
    const answers = Object.fromEntries(range(1, 40).map((number) => [number, [12, 31].includes(number) ? wrong(number) : right(number)]));
    const only = { at: AT, elapsed: null, late: false, answers, result: { correct: [38], voidUnanswered: 0, missed: [12, 31] } };
    window.localStorage.setItem(second, JSON.stringify({ v: 1, attempts: [only] }));
    const container = await open(12, "2-2");
    grade(container);
    expect(onward(container)).toEqual(["노트의 다음 문항 31번 →", "/gongin/2020/2-2/31"]);
    press(container, "노트에서 빼기");
    expect(JSON.parse(get("cbt-note:gongin-2020-2-2") as string).marks).toEqual([{ at: AT, removed: [12] }]);
    expect(get("cbt-note:gongin-2020-2-1")).toBeNull();
  });

  test("다른 교시와 다른 회차의 노트는 보지 않는다", async () => {
    saveLog(attempt(AT, allBut(12, 17)));
    window.localStorage.setItem("cbt-log:gongin-2016-1-1", get(LOG) as string);
    window.localStorage.setItem("cbt-log:gongin-2020-2-1", get(LOG) as string);
    window.localStorage.removeItem(LOG);
    const container = await open(12);
    grade(container);
    expect(onward(container)?.[1]).toBe("/gongin/2020/1-1/13");
    expect(container.textContent).not.toContain("노트");
  });
});

describe("노트에서 빼기", () => {
  beforeEach(() => saveLog(attempt(AT, allBut(12, 17, 31))));

  test("채점한 뒤에만 단추가 있다. 맞혀도 저절로 빠지지 않는다. 빼고 되돌려도 지난 풀이는 그대로다", async () => {
    const log = get(LOG);
    const container = await open(12);
    expect(within(container).queryByRole("button", { name: "노트에서 빼기" })).toBeNull();
    grade(container, right(12));
    expect(result(container)?.textContent).toMatch(/^맞음/);
    expect(get(NOTE)).toBeNull();

    press(container, "노트에서 빼기");
    expect(noteText(container)).toBe("12번을 노트에서 뺐습니다.이 교시에 2문항 남았습니다.");
    expect(within(container).getAllByRole("status").at(-1)?.textContent).toBe(noteText(container));
    expect(JSON.parse(get(NOTE) as string)).toEqual({ v: 2, marks: [{ at: AT, removed: [12] }] });
    // 노트를 따라가던 길은 뺀 뒤에도 이어진다. 다시 풀어도 그렇다.
    expect(onward(container)?.[1]).toBe("/gongin/2020/1-1/17");
    press(container, "다시 풀기");
    grade(container, wrong(12));
    expect(result(container)?.textContent).toMatch(/^틀림/);
    expect(onward(container)?.[1]).toBe("/gongin/2020/1-1/17");

    press(container, "되돌리기");
    expect(noteText(container)).toBe("오답노트에 있는 문항입니다.이 교시에 3문항 남았습니다.");
    expect(JSON.parse(get(NOTE) as string).marks).toEqual([{ at: AT, removed: [] }]);
    expect(within(container).getByRole("button", { name: "노트에서 빼기" })).toBeTruthy();
    expect(get(LOG)).toBe(log);
    expect(window.localStorage).toHaveLength(2);
  });

  test("되돌리기는 이 문항만 되돌린다. 같은 풀이에서 뺀 다른 문항은 빠진 채다", async () => {
    saveNote(17);
    const container = await open(12);
    grade(container);
    press(container, "노트에서 빼기");
    expect(JSON.parse(get(NOTE) as string).marks).toEqual([{ at: AT, removed: [12, 17] }]);
    press(container, "되돌리기");
    expect(JSON.parse(get(NOTE) as string).marks).toEqual([{ at: AT, removed: [17] }]);
    expect(noteText(container)).toContain("이 교시에 2문항 남았습니다.");
    expect(onward(container)?.[1]).toBe("/gongin/2020/1-1/31");
  });

  test("그 과목을 다른 탭에서 다시 풀면 앞의 풀이에서 한 일은 지금 것이 아니다", async () => {
    const again = [attempt(AT, allBut(12, 17, 31)), attempt(AT + 1, allBut(12, 17))];
    const container = await open(12);
    grade(container);
    const blocked = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("가득 참", "QuotaExceededError");
    });
    press(container, "노트에서 빼기");
    expect(noteText(container)).toContain("빼지 못했습니다.");
    blocked.mockRestore();
    // 새 풀이에서도 12번을 틀렸다. 앞에서 빼지 못했다는 글이 남지 않는다.
    saveLog(...again);
    storageChanged();
    expect(noteText(container)).toBe("오답노트에 있는 문항입니다.이 교시에 2문항 남았습니다.");
    // 새 풀이의 12번은 다른 탭에서 뺐다. 여기서 뺀 것이 아니므로 처음부터 노트에 없는 문항과 같다.
    window.localStorage.setItem(NOTE, JSON.stringify({ v: 2, marks: [{ at: AT + 1, removed: [12] }] }));
    storageChanged();
    expect(noteText(container)).toBeNull();
    expect(onward(container)?.[1]).toBe("/gongin/2020/1-1/13");
  });

  test("마지막 하나를 빼면 남은 문항이 없다고 하고 기록 쪽으로 잇는다", async () => {
    saveNote(12, 17);
    const container = await open(31);
    grade(container);
    press(container, "노트에서 빼기");
    expect(noteText(container)).toBe("31번을 노트에서 뺐습니다.이 교시에 남은 문항이 없습니다.");
    expect(onward(container)?.[1]).toBe("/gongin/record");
  });

  test("기록 쪽에서도 빠져 있고, 거기서 다시 넣으면 문항 쪽에서도 돌아온다", async () => {
    const container = await open(12);
    grade(container);
    press(container, "노트에서 빼기");
    const record = render(await RecordPage(pageProps({ exam: EXAM_ID }))).container;
    const listed = () => Array.from(record.querySelectorAll("[data-note] li a"), (link) => link.textContent);
    expect(listed()).toEqual(["17번", "31번"]);
    press(record, "뺀 문항 1개 다시 넣기");
    storageChanged();
    expect(listed()).toEqual(["12번", "17번", "31번"]);
    expect(noteText(container)).toContain("오답노트에 있는 문항입니다.");
    expect(within(container).getByRole("button", { name: "노트에서 빼기" })).toBeTruthy();
  });

  test("저장하지 못하면 빼지 못했다고, 되돌리지 못했다고 말한다", async () => {
    const container = await open(12);
    grade(container);
    const full = () =>
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("가득 참", "QuotaExceededError");
      });
    let blocked = full();
    press(container, "노트에서 빼기");
    expect(noteText(container)).toBe("이 브라우저에 저장하지 못해 12번을 빼지 못했습니다.이 교시에 3문항 남았습니다.");
    blocked.mockRestore();
    press(container, "노트에서 빼기");
    expect(noteText(container)).toContain("12번을 노트에서 뺐습니다.");
    blocked = full();
    press(container, "되돌리기");
    expect(noteText(container)).toBe("이 브라우저에 저장하지 못해 12번을 되돌리지 못했습니다.이 교시에 2문항 남았습니다.");
    blocked.mockRestore();
    press(container, "되돌리기");
    expect(noteText(container)).toContain("오답노트에 있는 문항입니다.");
  });

  test("초점: 결과 글 다음에 초점이 가는 것은 다음 링크이고, 빼고 되돌려도 초점은 그 단추에 남는다", async () => {
    const container = await open(12);
    grade(container);
    expect(document.activeElement).toBe(result(container));
    const targets = Array.from(container.querySelectorAll("[data-grade], a[href], button:not([disabled]), summary"));
    expect(targets[targets.indexOf(result(container) as HTMLElement) + 1].textContent).toBe("노트의 다음 문항 17번 →");
    const button = within(container).getByRole("button", { name: "노트에서 빼기" });
    button.focus();
    fireEvent.click(button);
    expect(document.activeElement).toBe(button);
    expect(button.textContent).toBe("되돌리기");
    fireEvent.click(button);
    expect(document.activeElement).toBe(button);
  });

  test("다른 탭에서 그 과목을 다시 풀어 단추가 사라지면 초점이 결과 글로 간다", async () => {
    const container = await open(12);
    grade(container);
    within(container).getByRole("button", { name: "노트에서 빼기" }).focus();
    saveLog(attempt(AT, allBut(12, 17, 31)), attempt(AT + 1, allBut(17)));
    storageChanged();
    await act(async () => {});
    expect(container.textContent).not.toContain("노트");
    expect(onward(container)?.[1]).toBe("/gongin/2020/1-1/13");
    expect(document.activeElement).toBe(result(container));
  });
});

describe("서버의 HTML과 저장", () => {
  test("노트가 있어도 서버에서 그린 HTML에는 노트에 관한 글이 없고, 어긋남 없이 붙는다. `채점` 단추는 같은 것이다", async () => {
    saveLog(attempt(AT, allBut(12, 17, 31)));
    const element = await page(12);
    const html = renderToString(element);
    expect(html).not.toContain("노트");
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = html;
    const button = within(container).getByRole("button", { name: "채점" });
    const errors: unknown[] = [];
    const app = await act(async () => hydrateRoot(container, element, { onRecoverableError: (error) => errors.push(error) }));
    expect(errors).toEqual([]);
    expect(noteText(container)).toContain("오답노트에 있는 문항입니다.");
    // 글은 단추와 한 줄에 놓인다. 위아래의 것이 밀리지 않는다.
    expect(within(container).getByRole("button", { name: "채점" })).toBe(button);
    expect(container.querySelector("[data-noted]")?.parentElement).toBe(button.parentElement);
    act(() => app.unmount());
    container.remove();
  });

  const good = () => JSON.stringify({ v: 1, attempts: [attempt(AT, allBut(12, 17))] });
  test.each<[string, () => void]>([
    ["저장소가 막힘", () =>
      void vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
        throw new DOMException("막음", "SecurityError");
      })],
    ["깨진 이력", () => window.localStorage.setItem(LOG, good().slice(0, -5))],
    ["모르는 판의 이력", () => window.localStorage.setItem(LOG, good().replace('"v":1', '"v":9'))],
    ["깨진 이력과 깨진 표시", () => {
      window.localStorage.setItem(LOG, "[1");
      window.localStorage.setItem(NOTE, "{");
    }],
    ["점수만 있고 번호가 없는 풀이", () => {
      const { result: { correct }, ...rest } = attempt(AT, allBut(12, 17));
      saveLog({ ...rest, result: { correct, voidUnanswered: 0 } });
    }],
    ["채점하지 못한 풀이", () => saveLog({ at: AT, elapsed: null, late: false, answers: allBut(12, 17) })],
  ])("%s: 노트가 없는 때와 같고 콘솔 오류가 없다", async (_name, prepare) => {
    const error = vi.spyOn(console, "error");
    prepare();
    const container = await open(12);
    grade(container);
    expect(onward(container)?.[1]).toBe("/gongin/2020/1-1/13");
    expect(container.textContent).not.toContain("노트");
    expect(error).not.toHaveBeenCalled();
  });

  test("뺀 표시만 깨졌거나 모르는 판이면 기록 쪽처럼 뺀 것이 없는 것으로 읽고, 모르는 판은 덮어쓰지 않는다", async () => {
    saveLog(attempt(AT, allBut(12, 17)));
    window.localStorage.setItem(NOTE, "{");
    const broken = await open(12);
    expect(noteText(broken)).toContain("2문항");
    cleanup();
    const unknown = JSON.stringify({ v: 9, marks: [{ at: AT, removed: [17] }] });
    window.localStorage.setItem(NOTE, unknown);
    const container = await open(12);
    grade(container);
    expect(onward(container)?.[1]).toBe("/gongin/2020/1-1/17");
    press(container, "노트에서 빼기");
    expect(noteText(container)).toContain("빼지 못했습니다.");
    expect(get(NOTE)).toBe(unknown);
  });
});

describe("이용권으로 여는 회차", () => {
  const openLocked = async (number: number) =>
    render(await LockedQuestionPage(pageProps({ exam: EXAM_ID, year: "2016", session: "1-1", number: String(number) }))).container;
  beforeEach(() => {
    saveLog(attempt(AT, allBut(12, 17)));
    window.localStorage.setItem("cbt-log:gongin-2016-1-1", get(LOG) as string);
    window.localStorage.removeItem(LOG);
  });

  test("이용권이 있으면 노트를 잇고 뺄 수 있다", async () => {
    request.pass = signPass({ examId: EXAM_ID, expiresAt: Date.now() + 60_000 }, SECRET);
    const container = await openLocked(12);
    grade(container);
    expect(onward(container)).toEqual(["노트의 다음 문항 17번 →", "/gongin/2016/1-1/17"]);
    press(container, "노트에서 빼기");
    expect(JSON.parse(get("cbt-note:gongin-2016-1-1") as string).marks).toEqual([{ at: AT, removed: [12] }]);
  });

  test("이용권이 없으면 안내뿐이고 노트에 관한 글이 없다", async () => {
    const container = await openLocked(12);
    expect(container.textContent).toContain("이용권이 있어야 풀 수 있는 회차입니다.");
    expect(container.textContent).not.toMatch(/노트|다음 문항/);
  });
});
