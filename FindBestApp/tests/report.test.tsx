import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { isValidElement } from "react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import CbtPage from "@/app/[exam]/[year]/[session]/cbt/page";
import QuestionPage from "@/app/[exam]/[year]/[session]/[number]/page";
import LockedCbtPage from "@/app/pass/[exam]/[year]/[session]/cbt/page";
import LockedQuestionPage from "@/app/pass/[exam]/[year]/[session]/[number]/page";
import { questionId } from "@/lib/content";
import { signPass } from "@/lib/entitlement";
import { questionPath, questionTitle } from "@/lib/exams";
import { buildEnv, reportEmail } from "@/lib/site";
import {
  EXAM_ID,
  FORBIDDEN_EXPRESSIONS,
  makeInventedRound,
  makeLockedRound,
  makeTempRoot,
  pageProps,
  removeDir,
  setExamsDir,
} from "./exams/helpers";

// 오류 신고(W-6): 받는 주소를 읽는 일, 문항 쪽 200개의 링크, 채점한 문항 다시 보기의 링크, 값이 없을 때 아무것도 없는 것.
// 2025년과 2016년은 지어낸 회차다.

const TO = "report@example.test";
const SITE = "https://example.test";
const SECRET = "가짜 열쇠 ".repeat(4);
const COUNTS = { "1-1": 80, "2-1": 80, "2-2": 40 };
/** 신고 링크와 그 글에만 있는 말. `신고`, `이의신청`, `운영자`는 문항의 글에도 나온다. */
const TRACE = /mailto|오류 신고|오류를 메일|메일 (앱|주소)|이 사이트의 운영자|report/i;

const request = vi.hoisted(() => ({ pass: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "pass" && request.pass !== undefined ? { name, value: request.pass } : undefined),
  }),
}));

let root = "";

beforeAll(() => {
  root = makeTempRoot("report");
  makeInventedRound(makeLockedRound(root), 2016);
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
  setExamsDir(root);
  vi.stubEnv("REPORT_EMAIL", TO);
  vi.stubEnv("SITE_URL", SITE);
  vi.stubEnv("PASS_SECRET", SECRET);
  request.pass = signPass({ examId: EXAM_ID, expiresAt: Date.now() + 3_600_000 }, SECRET);
  window.localStorage.clear();
  window.history.pushState(null, "");
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  setExamsDir(null);
});

const props = (year: string, session: string, number = "1") => pageProps({ exam: EXAM_ID, year, session, number });
const mailLinks = (container: Element) => Array.from(container.querySelectorAll('a[href^="mailto:"]'));
function parsed(html: string): HTMLElement {
  const container = document.createElement("div");
  container.innerHTML = html;
  return container;
}

/** `mailto:` 주소를 RFC 6068대로 푼다. 제목과 본문 말고 다른 칸이 있으면 실패한다. */
function readMailto(href: string): { to: string; subject: string; body: string } {
  expect(href).toMatch(/^mailto:[^?]+\?subject=[^&=]+&body=[^&=]+$/);
  const [to, query] = href.slice("mailto:".length).split("?");
  const [subject, body] = query.split("&").map((field) => decodeURIComponent(field.slice(field.indexOf("=") + 1)));
  return { to, subject, body };
}

/** 링크가 그 문항의 것이고, 채운 글이 세 줄 말고는 한 글자도 더 없는지 본다(기준 3·5). */
function expectReport(link: Element, name: string, id: string, address: string): void {
  const href = link.getAttribute("href") ?? "";
  expect(readMailto(href)).toEqual({
    to: TO,
    subject: `오류 신고: ${name}`,
    body: `문항: ${name}\r\n식별자: ${id}\r\n주소: ${address}\r\n\r\n`,
  });
  // 빈칸은 %20, 줄바꿈은 %0D%0A이고 제목에는 줄바꿈이 없다.
  expect(href).toMatch(/^[\x21-\x7e]+$/);
  expect(href).not.toContain("+");
  expect(href.split("&body=")[0]).not.toMatch(/%0[AD]/i);
  expect(href.split("%0D%0A")).toHaveLength(5);
  expect(href.replaceAll("%0D%0A", "")).not.toMatch(/%0[AD]/i);
  expect(href.length).toBeLessThanOrEqual(2000);
  expect(link.hasAttribute("target")).toBe(false);
}

describe("REPORT_EMAIL", () => {
  test.each([TO, "a.b_c+d-1@mail.example.test", `${"a".repeat(30)}@example.test`])("%j를 그대로 받는다", (given) => {
    vi.stubEnv("REPORT_EMAIL", given);
    expect(reportEmail()).toBe(given);
  });

  test.each([undefined, ""])("%j이면 받는 주소가 없다", (given) => {
    vi.stubEnv("REPORT_EMAIL", given);
    expect(reportEmail()).toBeNull();
  });

  test.each([
    "secret.example.test",
    "secret@a@example.test",
    "@example.test",
    "secret@",
    "secret@localhost",
    "secret@example..test",
    "secret@.example.test",
    "secret@example.test.",
    "se cret@example.test",
    " secret@example.test",
    "secret@example.test ",
    "secret@example.test\n",
    "secret@example.test\r\nx",
    "secret@example.test?cc=x@example.test",
    "secret@example.test&body=x",
    "secret@example.test,b@example.test",
    "secret@example.test;b@example.test",
    "secret#b@example.test",
    "secret%0Ab@example.test",
    "<secret@example.test>",
    "mailto:secret@example.test",
    "비밀secret@example.test",
    "secret@보기.test",
  ])("%j는 까닭을 말하며 던진다. 받은 값은 되찍지 않는다", (given) => {
    vi.stubEnv("REPORT_EMAIL", given);
    let message = "";
    try {
      buildEnv(); // next.config.ts가 부르므로 빌드가 여기서 멈춘다
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/REPORT_EMAIL이 잘못됐습니다. 메일 주소 하나여야 합니다/);
    expect(message).not.toMatch(/secret|비밀/);
  });

  test("next.config.ts가 빌드에 준 값을 굳힌다. 없는 값도 빈 글자로 굳혀, 띄울 때 준 값이 들어오지 않는다", async () => {
    vi.resetModules();
    expect((await import("@/next.config")).default.env).toEqual({ SITE_URL: SITE, REPORT_EMAIL: TO, OFFLINE_ENABLED: "false" });
    vi.stubEnv("REPORT_EMAIL", undefined);
    vi.stubEnv("SITE_URL", undefined);
    vi.resetModules();
    expect((await import("@/next.config")).default.env).toEqual({ SITE_URL: "", REPORT_EMAIL: "", OFFLINE_ENABLED: "false" });
  });
});

describe("문항 쪽", () => {
  test.each([
    ["SITE_URL이 있으면 절대 주소", SITE, SITE],
    ["SITE_URL이 없으면 경로", undefined, ""],
  ])("2026년 200개에 그 문항의 링크가 하나씩 있다. %s를 적는다", async (_name, site, prefix) => {
    vi.stubEnv("SITE_URL", site);
    const seen = new Set<string>();
    for (const [session, count] of Object.entries(COUNTS)) {
      const [stage, period] = session.split("-").map(Number);
      for (let number = 1; number <= count; number += 1) {
        const container = parsed(renderToString(await QuestionPage(props("2026", session, String(number)))));
        const links = mailLinks(container);
        expect(links).toHaveLength(1);
        const place = { stage, period };
        const name = questionTitle({ year: 2026, round: 37, examName: "공인중개사" }, place, number);
        const id = questionId({ exam: { id: EXAM_ID, year: 2026 }, session: place }, number);
        expectReport(links[0], name, id, prefix + questionPath({ examId: EXAM_ID, year: 2026 }, place, number));
        expect(container.querySelector("h1")?.textContent).toBe(name);
        seen.add(links[0].getAttribute("href") ?? "");
      }
    }
    expect(seen.size).toBe(200);
  });

  test("링크 곁에 받는 주소가 글로 있고, 알릴 말이 모두 있다. 약속하는 말은 없다", async () => {
    const container = parsed(renderToString(await QuestionPage(props("2026", "1-1", "12"))));
    const section = mailLinks(container)[0].closest("section");
    expect(Array.from(section?.querySelectorAll("a, p") ?? [], ({ textContent }) => textContent)).toEqual([
      "이 문항의 오류를 메일로 알리기",
      "틀린 글자, 틀린 정답, 바뀐 법을 메일로 받습니다.",
      "메일 앱이 열리지 않으면 아래 주소로 보내 주세요. 문항의 출처에 적힌 문항 이름도 함께 적어 주세요.",
      TO,
      "한국산업인력공단에 하는 정답 이의신청이 아닙니다.",
      "메일을 보내면 보낸 사람의 메일 주소가 이 사이트의 운영자에게 전해집니다.",
    ]);
    // 적어 달라고 한 문항 이름이 출처에 그대로 있다.
    expect(container.querySelector("article")?.textContent).toContain("출처: 2026년 제37회 공인중개사 1차 1교시 12번");
    expect(section?.textContent).not.toMatch(/답장|답변|회신|빠른|이내|안에|삭제|지웁|지우/);
    expect(section?.textContent).not.toMatch(FORBIDDEN_EXPRESSIONS);
    expect(mailLinks(container)[0].className).toContain("min-h-12");
    expect(section?.querySelector("[data-report-to]")?.className).toContain("wrap-anywhere");
  });
});

describe("푸는 화면", () => {
  const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
  /** 화면에 보이는 신고 링크가 그 번호의 것 하나인지 본다. */
  const expectOnly = (container: HTMLElement, number: number, session = "1-1", title = "1차 1교시") => {
    const links = mailLinks(container);
    expect(links).toHaveLength(1);
    expect(links[0].closest("[hidden]")).toBeNull();
    expectReport(
      links[0],
      `2026년 제37회 공인중개사 ${title} ${number}번`,
      `gongin-2026-${session}-${number}`,
      `${SITE}/gongin/2026/${session}/${number}`,
    );
  };

  test("시작 화면, 푸는 중, 멈춤, 결과에는 없고 채점한 문항에만 있다. 문항을 옮기면 링크도 바뀐다", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ answers: Array.from({ length: 80 }, () => [1]) }));
    const page = await CbtPage(props("2026", "1-1"));
    expect(renderToString(page)).not.toMatch(TRACE);
    const container = await act(async () => render(page).container);
    expect(container.innerHTML).not.toMatch(TRACE);
    await press("시간 재고 풀기");
    fireEvent.click(container.querySelector('input[name="q-1"][value="3"]') as Element);
    await press("다음");
    expect(container.innerHTML).not.toMatch(TRACE);
    await press("멈추기");
    expect(container.innerHTML).not.toMatch(TRACE);
    await press("계속");
    await press("제출");
    await press("제출하기");
    expect(container.innerHTML).not.toMatch(TRACE);

    await press("1번");
    expectOnly(container, 1);
    await press("다음");
    expectOnly(container, 2);
    fireEvent.click(screen.getByRole("button", { name: /^80번,/, hidden: true }));
    expectOnly(container, 80);
    // 누르는 것을 막지 않고(브라우저가 메일 앱을 연다), 보던 문항이 그대로다.
    mailLinks(container)[0].addEventListener("click", (event) => {
      expect(event.defaultPrevented).toBe(false);
      event.preventDefault(); // jsdom은 mailto:로 가지 못한다
    });
    await act(async () => void fireEvent.click(mailLinks(container)[0]));
    expectOnly(container, 80);
    expect(container.querySelector("[data-grade]")?.closest("[hidden]")).toBeNull();

    await press("결과로 돌아가기");
    expect(container.innerHTML).not.toMatch(TRACE);
  });
});

describe("잠긴 회차", () => {
  test("이용권으로 열면 문항 쪽에 그 문항의 링크가 있다. 옛 꼴의 2차는 이름이 `2차`다", async () => {
    const link = async (year: string, session: string, number: string) =>
      mailLinks(parsed(renderToString(await LockedQuestionPage(props(year, session, number)))));
    const [divided, ...rest] = await link("2025", "2-2", "40");
    expect(rest).toEqual([]);
    expectReport(divided, "2025년 제36회 공인중개사 2차 2교시 40번", "gongin-2025-2-2-40", `${SITE}/gongin/2025/2-2/40`);
    const [old] = await link("2016", "2-1", "120");
    expectReport(old, "2016년 제27회 공인중개사 2차 120번", "gongin-2016-2-1-120", `${SITE}/gongin/2016/2-1/120`);
  });

  test("이용권 안내에는 없다", async () => {
    request.pass = undefined;
    for (const page of [await LockedQuestionPage(props("2025", "1-1")), await LockedCbtPage(props("2025", "1-1"))]) {
      const html = renderToString(page);
      expect(html).toContain("이용권이 있어야 풀 수 있는 회차입니다.");
      expect(html).not.toMatch(TRACE);
    }
  });
});

/** 그 안의 조각이 `report`라는 칸을 받는가. */
function passesReport(node: unknown): boolean {
  if (Array.isArray(node)) return node.some(passesReport);
  if (!isValidElement<{ children?: unknown }>(node)) return false;
  return "report" in node.props || passesReport(node.props.children);
}

describe("받는 주소가 없으면 링크도 글도 없다", () => {
  test.each([undefined, ""])("REPORT_EMAIL=%j", async (given) => {
    vi.stubEnv("REPORT_EMAIL", given);
    for (const page of [
      await QuestionPage(props("2026", "1-1")),
      await CbtPage(props("2026", "1-1")),
      await LockedQuestionPage(props("2025", "1-1")),
    ]) {
      expect(renderToString(page)).not.toMatch(TRACE);
      // 브라우저 조각에 `report`라는 칸도 넘기지 않는다. 비었어도 있으면 HTML에 실리는 자료가 달라진다.
      expect(passesReport((page.type as (props: unknown) => unknown)(page.props))).toBe(false);
    }
    vi.stubGlobal("fetch", async () => Response.json({ answers: Array.from({ length: 80 }, () => [1]) }));
    const run = { state: "submitted", at: 1000, elapsed: 1000, late: false };
    window.localStorage.setItem("cbt:gongin-2026-1-1", JSON.stringify({ v: 2, answers: { 1: 2 }, current: 1, run }));
    const page = await CbtPage(props("2026", "1-1"));
    const container = await act(async () => render(page).container);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "1번" })));
    expect(container.querySelector("[data-grade]")).not.toBeNull();
    expect(container.innerHTML).not.toMatch(TRACE);
  });
});
