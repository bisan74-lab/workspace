import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { SiteFooter } from "@/app/_components/site-footer";
import RootLayout from "@/app/layout";
import NotFound from "@/app/not-found";
import {
  answerSource,
  FOOTER_NOTICES,
  gradingNotice,
  type NoticeSentence,
  resultNotices,
  SOURCE_SITE_URL,
  sourceNotice,
} from "@/lib/attribution";
import { examDefinitionDraft } from "./content/helpers";
import { FORBIDDEN_EXPRESSIONS } from "./exams/helpers";

// 출처 표시와 꼬리말의 글(W-1 수용 기준 10). 글은 lib/attribution.ts 한 곳에 있다.

const sentenceText = (sentence: NoticeSentence) => sentence.map((part) => part.text).join("");

const ROUND = {
  examName: "공인중개사",
  publisher: "한국산업인력공단",
  year: 2026,
  round: 37,
  attribution: examDefinitionDraft().attribution,
};
/** 한 차수만 싣는 종목의 회차. */
const ONLY_FIRST = {
  examName: "주택관리사보",
  publisher: "한국산업인력공단",
  year: 2026,
  round: 29,
  attribution: { author: "지어낸 부서", archive: "지어낸 자료실" },
  onlyStage: 1,
};

describe("꼬리말", () => {
  test("세 문장이다: 공단이 운영하는 곳이 아니다 / 옮겨 적은 자료라 원문과 다를 수 있다 / 공식 자료는 큐넷에서 확인한다", () => {
    expect(FOOTER_NOTICES.map(sentenceText)).toEqual([
      "이 사이트는 한국산업인력공단이 운영하는 곳이 아닙니다.",
      "실린 문제와 정답은 공단이 공개한 자료를 옮겨 적은 것이라 원문과 다를 수 있습니다.",
      "공식 문제지와 최종정답은 큐넷(q-net.or.kr)에서 확인하세요.",
    ]);
  });

  test("화면 조각이 세 문장을 그리고, 큐넷으로 가는 링크를 둔다", () => {
    const { container } = render(<SiteFooter />);
    const footer = container.querySelector("footer");
    expect(footer).not.toBeNull();
    for (const sentence of FOOTER_NOTICES) {
      expect(footer?.textContent).toContain(sentenceText(sentence));
    }
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([SOURCE_SITE_URL]);
    expect(footer?.querySelectorAll("img, svg, button")).toHaveLength(0);
  });

  test("뿌리 레이아웃에 있어 모든 쪽과 없는 주소 화면에 나온다", () => {
    const html = renderToStaticMarkup(
      <RootLayout>
        <NotFound />
      </RootLayout>,
    );
    expect(html).toContain("페이지를 찾을 수 없습니다");
    expect(html.match(/<footer/g)).toHaveLength(1);
    expect(html.indexOf("</main>")).toBeLessThan(html.indexOf("<footer"));
    expect(html).toContain("이 사이트는 한국산업인력공단이 운영하는 곳이 아닙니다.");
    expect(html).toContain("실린 문제와 정답은 공단이 공개한 자료를 옮겨 적은 것이라 원문과 다를 수 있습니다.");
    expect(html).toContain("공식 문제지와 최종정답은 ");
    expect(html).toContain("에서 확인하세요.");
  });

  test("미리 만든 HTML에서 문장이 끊기지 않는다(문장 안에 주석이 끼지 않는다)", () => {
    const html = renderToString(<SiteFooter />);
    expect(html).not.toContain("<!--");
    expect(html).toContain(`<a href="${SOURCE_SITE_URL}"`);
  });
});

describe("회차의 출처 표시", () => {
  test("문장 둘이고 값은 받은 회차에서 온다", () => {
    expect(sourceNotice(ROUND).map(sentenceText)).toEqual([
      "이 회차의 문제와 정답은 한국산업인력공단이 2026년에 작성하여 공공누리 제1유형으로 개방한 「2026년 제37회 공인중개사 시험문제지」와 「2026년 제37회 공인중개사 최종정답」(작성자: 인문교육출제부)을 옮겨 적은 것입니다.",
      "원본은 한국산업인력공단 큐넷(q-net.or.kr)의 자격별 자료실에서 무료로 내려받을 수 있습니다.",
    ]);
    expect(sourceNotice({ ...ROUND, year: 2025, round: 36 }).map(sentenceText)[0]).toContain(
      "2025년에 작성하여 공공누리 제1유형으로 개방한 「2025년 제36회 공인중개사 시험문제지」와 「2025년 제36회 공인중개사 최종정답」",
    );
  });

  test("큐넷으로 가는 링크 토막이 있다", () => {
    const linked = sourceNotice(ROUND)
      .flat()
      .filter((part) => part.href !== undefined);
    expect(linked).toEqual([{ text: "큐넷(q-net.or.kr)", href: "https://www.q-net.or.kr/" }]);
  });

  test("기관 이름 뒤의 조사는 받침에 맞춘다", () => {
    const first = (publisher: string) => sentenceText(sourceNotice({ ...ROUND, publisher })[0]);
    expect(first("한국산업인력공단")).toContain("한국산업인력공단이 2026년에");
    expect(first("지어낸 협회")).toContain("지어낸 협회가 2026년에");
    expect(first("ABC")).toContain("ABC이(가) 2026년에");
  });

  test("한 차수만 싣는 종목은 저작물 이름에 차수가 들고, 작성자와 자료실은 받은 값이다", () => {
    expect(sourceNotice(ONLY_FIRST).map(sentenceText)).toEqual([
      "이 회차의 문제와 정답은 한국산업인력공단이 2026년에 작성하여 공공누리 제1유형으로 개방한 「2026년 제29회 주택관리사보 1차 시험문제지」와 「2026년 제29회 주택관리사보 1차 최종정답」(작성자: 지어낸 부서)을 옮겨 적은 것입니다.",
      "원본은 한국산업인력공단 큐넷(q-net.or.kr)의 지어낸 자료실에서 무료로 내려받을 수 있습니다.",
    ]);
    expect(answerSource(ONLY_FIRST)).toBe(
      "한국산업인력공단이 공개한 「2026년 제29회 주택관리사보 1차 최종정답」을 옮겨 적은 것입니다.",
    );
    expect(resultNotices(ONLY_FIRST, 1).map(sentenceText)).toEqual([
      "점수와 판정은 이 사이트가 셈한 것입니다. 한국산업인력공단의 공식 채점 결과가 아닙니다.",
      "정답의 출처: 2026년 제29회 주택관리사보 1차 최종정답, 한국산업인력공단 큐넷(q-net.or.kr)",
    ]);
  });
});

describe("결과 화면의 글", () => {
  test("공단의 공식 채점이 아니라는 말과 정답의 출처, 큐넷 링크가 있다", () => {
    const notices = resultNotices(ROUND, 1);
    expect(notices.map(sentenceText)).toEqual([
      "점수와 판정은 이 사이트가 셈한 것입니다. 한국산업인력공단의 공식 채점 결과가 아닙니다.",
      "정답의 출처: 2026년 제37회 공인중개사 최종정답, 한국산업인력공단 큐넷(q-net.or.kr)",
    ]);
    expect(notices.flat().flatMap(({ href }) => href ?? [])).toEqual([SOURCE_SITE_URL]);
  });

  test("1차에 떨어지면 2차가 무효라는 말은 2차에만 붙는다", () => {
    expect(resultNotices(ROUND, 2).map(sentenceText)).toEqual([
      "실제 시험에서 1차와 2차를 함께 본 경우, 1차에 합격하지 못하면 2차는 무효입니다. 여기의 판정에는 넣지 않았습니다.",
      ...resultNotices(ROUND, 1).map(sentenceText),
    ]);
  });
});

test("문항 쪽의 글: 정답을 어디서 옮겨 적었는지와 공단의 채점이 아니라는 말", () => {
  expect(answerSource(ROUND)).toBe("한국산업인력공단이 공개한 「2026년 제37회 공인중개사 최종정답」을 옮겨 적은 것입니다.");
  expect(gradingNotice(ROUND)).toBe("채점은 이 사이트가 한 것입니다. 한국산업인력공단의 공식 채점이 아닙니다.");
});

describe("쓰면 안 되는 표현", () => {
  test("꼬리말과 출처 표시와 결과 화면과 문항 쪽의 글에 없다", () => {
    for (const sentence of [...FOOTER_NOTICES, ...sourceNotice(ROUND), ...resultNotices(ROUND, 2)]) {
      expect(sentenceText(sentence)).not.toMatch(FORBIDDEN_EXPRESSIONS);
    }
    expect(answerSource(ROUND) + gradingNotice(ROUND)).not.toMatch(FORBIDDEN_EXPRESSIONS);
  });

  test("정규식이 나쁜 예를 잡는다(검사가 헛돌지 않는다)", () => {
    for (const bad of [
      "한국산업인력공단 공식 기출",
      "큐넷 제공 자료",
      "공단과 제휴한 서비스",
      "본 공공저작물은 공공누리 \"출처표시\" 조건에 따라 이용할 수 있습니다.",
      "원문과 동일합니다",
      "Q-Net 인증",
    ]) {
      expect(bad).toMatch(FORBIDDEN_EXPRESSIONS);
    }
  });
});
