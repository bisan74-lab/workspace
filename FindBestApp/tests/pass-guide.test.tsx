import path from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import ExamPage from "@/app/[exam]/page";
import RoundPage from "@/app/[exam]/[year]/page";
import { GuideContent, guideTexts } from "@/app/_components/pass-guide";
import { accessOf, findExam, findLockedAddress, type LockedPlace, listExams } from "@/lib/exams";
import {
  DIVIDED_SESSIONS,
  EXAM_ID,
  FORBIDDEN_EXPRESSIONS,
  makeInventedRound,
  makeOneRound,
  makeTempRoot,
  pageProps,
  removeDir,
  setExamsDir,
} from "./exams/helpers";

// 이용권 안내(M-2). 회차는 실제 2026년(무료)과 지어낸 2014~2025년이다. 이용권으로 여는 것은 열이고 2017·2018년은 아직 열지 않았다.
// 주소와 이용권의 판정은 `pass-pages.test.tsx`가, 기록 쪽은 `record-page.test.tsx`가 본다.

const PASS_YEARS = [2025, 2024, 2023, 2022, 2021, 2020, 2019, 2016, 2015, 2014];
const UNOPENED_YEARS = [2018, 2017];
const LIST = PASS_YEARS.map((year) => `${year}년 제${year - 1989}회`).join(", ");
const NOT_SOLD = "이용권은 아직 판매하지 않습니다.";
/** 안내에 없어야 하는 말: 없는 기능, 값, 때, 사는 법, 부풀린 수, 무료인 것을 파는 것처럼 적기. */
const ABSENT = /해설|AI|[0-9]\s*원|₩|가격|무료 체험|[0-9]+월|[0-9]+일|곧|예정|출시|준비 중|구매|결제|로그인|가입|모든 회차|전 회차|[0-9]+개|[0-9,]{4,}\s*문항|기록|오답노트|서명|기한|만료/;

let root = "";
let all = "";
let one = "";

beforeAll(() => {
  root = makeTempRoot("pass-guide");
  all = makeOneRound(path.join(root, "all"));
  one = makeOneRound(path.join(root, "one"));
  for (const year of [...PASS_YEARS, ...UNOPENED_YEARS]) {
    if (year <= 2016) makeInventedRound(all, year);
    else makeInventedRound(all, year, DIVIDED_SESSIONS);
  }
});

afterAll(() => {
  removeDir(root);
});

beforeEach(() => {
  setExamsDir(all);
});

afterEach(() => {
  cleanup();
  setExamsDir(null);
});

function place(year: number, session = "1-1"): LockedPlace {
  const found = findLockedAddress(EXAM_ID, String(year), session);
  if (found === null) throw new Error("잠긴 회차에 없는 주소다");
  return found;
}
/** 글. 문단이 붙지 않게 태그를 빈칸으로 바꾼다. */
const textOf = (html: string) => html.replaceAll(/<[^>]*>/g, " ").replaceAll(/\s+/g, " ");
const openRound = async (year: number) => render(await RoundPage(pageProps({ exam: EXAM_ID, year: String(year) }))).container;

test("회차를 셋으로 가른다: 무료 하나, 이용권 열, 아직 열지 않은 둘", () => {
  const rounds = findExam(EXAM_ID)?.rounds ?? [];
  const years = (access: string) => rounds.filter((round) => accessOf(round) === access).map(({ year }) => year);
  expect([years("free"), years("pass"), years("unopened")]).toEqual([[2026], PASS_YEARS, UNOPENED_YEARS]);
});

test("잠긴 회차의 자리를 찾는 함수는 문항의 글과 정답을 내지 않고, 무료 회차와 없는 주소에는 null이다", () => {
  expect(Object.keys(place(2025)).sort()).toEqual(["exam", "round", "session"]);
  expect(JSON.stringify(place(2025))).not.toMatch(/지어낸 (1차|2차) 물음|지어낸 보기|"(stem|choices|questions|answers)"/);
  expect(findLockedAddress(EXAM_ID, "2016", "2-1", "120")).not.toBeNull();
  for (const [year, session, number] of [["2026", "1-1"], ["1999", "1-1"], ["2025", "9-9"], ["2016", "2-2"], ["2016", "2-1", "121"], ["2025", "1-1", "01"]]) {
    expect([year, session, number, findLockedAddress(EXAM_ID, year, session, number)]).toEqual([year, session, number, null]);
  }
  expect(findLockedAddress("nope", "2025", "1-1")).toBeNull();
});

describe("안내의 글", () => {
  test.each(PASS_YEARS)("%i년: 여는 회차, 할 수 있는 일, 판매하지 않는다는 것, 법이 다를 수 있다는 것만 말한다", (year) => {
    for (const at of ["read", "cbt", 12] as const) {
      const html = renderToString(<GuideContent {...place(year)} at={at} />);
      const text = textOf(html);
      const { title, description } = guideTexts(place(year), at);
      expect(text).toContain(`이용권으로 여는 회차: ${LIST} `);
      for (const ability of ["문제 읽기", "시간 재고 풀기", "과목별 채점", "틀린 문항 다시 보기"]) expect(text).toContain(ability);
      expect(text.split(NOT_SOLD)).toHaveLength(2);
      expect(text).toContain("문제와 정답은 그 해 시험의 것이라 지금의 법과 다를 수 있습니다.");
      expect(`${text} ${title} ${description}`).not.toMatch(ABSENT);
      expect(`${text} ${title} ${description}`).not.toMatch(FORBIDDEN_EXPRESSIONS);
      expect(title).toContain(`${year}년 제${year - 1989}회`);
      expect(html).not.toMatch(/<(button|form|input|script)/);
    }
  });

  test.each(UNOPENED_YEARS)("%i년: 아직 풀 수 없다고만 하고, 이용권도 여는 때도 말하지 않는다", async (year) => {
    const { title, description } = guideTexts(place(year), "cbt");
    const guide = textOf(renderToString(<GuideContent {...place(year)} at="cbt" />));
    const page = (await openRound(year)).textContent ?? "";
    for (const text of [guide, page]) {
      expect(text).toContain("아직 열지 않음");
      expect(text).toContain("아직 풀 수 없는 회차입니다.");
    }
    expect(`${guide} ${page} ${title} ${description}`).not.toMatch(/이용권|판매|예정|곧|언제|[0-9]+월/);
  });

  test("이용권으로 여는 회차가 자료에 하나뿐이면 그것만 말한다", () => {
    setExamsDir(makeInventedRound(makeInventedRound(makeOneRound(path.join(root, "few")), 2016), 2018, DIVIDED_SESSIONS));
    const text = textOf(renderToString(<GuideContent {...place(2016)} at="read" />));
    expect(text).toContain("이용권으로 여는 회차: 2016년 제27회 이 회차들에서");
  });
});

describe("회차 쪽", () => {
  test.each(PASS_YEARS)("%i년: 안내가 있고 교시마다 풀기와 문제 읽기 링크가 있다", async (year) => {
    const container = await openRound(year);
    const guide = within(screen.getByRole("region", { name: "이용권 안내" }));
    expect(guide.getByText(NOT_SOLD)).toBeTruthy();
    expect(guide.getByText(`이용권으로 여는 회차: ${LIST}`)).toBeTruthy();
    expect(container.querySelector("header")?.textContent).toContain("이용권이 있어야 풀 수 있는 회차입니다.");
    const names = year <= 2016 ? ["1차", "2차"] : ["1차 1교시", "2차 1교시", "2차 2교시"];
    const segments = year <= 2016 ? ["1-1", "2-1"] : ["1-1", "2-1", "2-2"];
    const links = Array.from(container.querySelectorAll("section > ol a"));
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual(
      names.flatMap((name, i) => [
        [`${name} 풀기`, `/gongin/${year}/${segments[i]}/cbt`],
        [`${name} 문제 읽기`, `/gongin/${year}/${segments[i]}`],
      ]),
    );
    for (const link of links) expect(link.className).toContain("min-h-12");
    const rest = container.textContent?.replace(/출처이 회차의[\s\S]*$/, "");
    expect(rest).not.toMatch(ABSENT);
  });

  test.each(UNOPENED_YEARS)("%i년: 교시로 가는 링크가 없다", async (year) => {
    const container = await openRound(year);
    expect(container.querySelectorAll("section > ol > li")).toHaveLength(3);
    expect(container.innerHTML).not.toMatch(new RegExp(`/gongin/${year}/`));
    expect(screen.queryByRole("region", { name: "이용권 안내" })).toBeNull();
  });
});

test("종목 홈: 회차마다 셋 가운데 하나의 표시가 글자로 있고, 판매하지 않는다는 문장이 한 번 있다", async () => {
  const { container } = render(await ExamPage(pageProps({ exam: EXAM_ID })));
  const items = within(within(screen.getByRole("region", { name: "회차" })).getByRole("list")).getAllByRole("listitem");
  const badges = items.map((item) => /(무료|이용권|아직 열지 않음)$/.exec(item.textContent ?? "")?.[1]);
  const count = (badge: string) => badges.filter((other) => other === badge).length;
  expect([count("무료"), count("이용권"), count("아직 열지 않음")]).toEqual([1, 10, 2]);
  expect(items.filter((_, i) => badges[i] === "아직 열지 않음").map((item) => item.textContent?.slice(0, 5))).toEqual(["2018년", "2017년"]);
  expect(container.textContent?.split(NOT_SOLD)).toHaveLength(2);
});

test("무료 회차만 있으면(공개 묶음) 종목 홈과 회차 쪽에 이용권도 아직 열지 않음도 없다", async () => {
  setExamsDir(one);
  expect(listExams()[0].rounds).toHaveLength(1);
  const html = renderToString(await ExamPage(pageProps({ exam: EXAM_ID }))) + renderToString(await RoundPage(pageProps({ exam: EXAM_ID, year: "2026" })));
  expect(html).not.toMatch(/이용권|아직 열지 않음|2025년/);
});
