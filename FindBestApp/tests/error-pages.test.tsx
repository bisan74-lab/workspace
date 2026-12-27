import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type ComponentType, createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import ErrorPage from "@/app/error";
import GlobalError from "@/app/global-error";

// 오류 화면(W-18). Next.js는 오류와 다시 그리는 함수를 넘긴다. 화면이 그것을 쓰지 않는 것까지 본다.

const SECRET = "비밀-오류-글 /srv/content/exams/2-1.json";
const DIGEST = "3141592653";
const given = { error: Object.assign(new Error(SECRET), { digest: DIGEST }), retry: () => {}, reset: () => {} };
const withError = (screen: ComponentType) => createElement(screen as ComponentType<typeof given>, given);

afterEach(() => {
  // `document`에 그린 것을 먼저 치운다.
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// `document`에 그리는 것이 먼저다. React는 다른 곳에 한 번이라도 그린 `document`에는 누르기를 듣는 일을 다시 걸지 않는다.
describe.each([
  { name: "global-error", open: () => render(withError(GlobalError), { container: document, baseElement: document.documentElement }) },
  { name: "error", open: () => render(withError(ErrorPage)) },
])("$name", ({ open }) => {
  test("한글로 알리고, 저장된 답과 기록은 그대로라고 말하고, 초점이 제목에 있다", () => {
    open();
    const heading = screen.getByRole("heading", { level: 1, name: "화면을 열지 못했습니다" });
    expect(document.activeElement).toBe(heading);
    screen.getByText("이 브라우저에 저장된 답과 기록은 그대로 있습니다. 저장되지 않는다는 안내가 나왔다면 고른 답은 남지 않습니다.");
    // 서버에서 난 오류면 쪽의 제목이 없어 탭에 주소가 보인다.
    expect(document.title).toBe("화면을 열지 못했습니다");
  });

  test("오류의 내용과 번호를 보이지 않고 어디로도 보내지 않는다. 영어도 없다", () => {
    const send = vi.fn();
    vi.stubGlobal("fetch", send);
    vi.stubGlobal("navigator", { ...navigator, sendBeacon: send });
    const log = vi.spyOn(console, "error");
    open();
    const { outerHTML } = document.documentElement;
    expect(outerHTML).not.toContain("비밀");
    expect(outerHTML).not.toContain("content/exams");
    expect(outerHTML).not.toContain(DIGEST);
    expect(document.body.textContent).not.toMatch(/[A-Za-z0-9]/);
    expect(send).not.toHaveBeenCalled();
    expect(log.mock.calls.flat().join()).not.toContain("비밀");
  });

  test('"다시 열기"는 같은 주소를 새로 읽고, "홈으로 가기"는 `/`로 간다', () => {
    const reload = vi.fn();
    open();
    vi.stubGlobal("location", { reload });
    fireEvent.click(screen.getByRole("button", { name: "다시 열기" }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["홈으로 가기", "/"]]);
  });
});

test("틀까지 깨진 때의 화면은 언어와 바탕색을 스스로 갖추고, 그 밖은 오류 화면 그대로다", () => {
  const html = renderToString(withError(GlobalError));
  expect(html).toContain('<html lang="ko">');
  expect(html).toMatch(/<body class="[^"]*\bbg-white\b[^"]*\bdark:bg-neutral-950\b/);
  const main = (text: string) => /<main.*<\/main>/.exec(text)?.[0];
  expect(main(html)).toBeDefined();
  expect(main(html)).toBe(main(renderToString(withError(ErrorPage))));
  // 틀의 CSS가 오지 않으므로 스스로 불러야 한다. 시험은 CSS를 그리지 않아 글로 본다.
  expect(readFileSync("app/global-error.tsx", "utf8")).toMatch(/^import "\.\/globals\.css";$/m);
});
