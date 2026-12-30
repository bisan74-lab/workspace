import type { ExamAttribution } from "./content/index.ts";
import { questionTitle } from "./exams/labels.ts";

// 출처 표시와 꼬리말의 글. 이 글은 여기 한 곳에만 둔다(화면 조각은 받아서 그리기만 한다).
//
// 무엇을 적고 무엇을 적지 않는지는 docs/facts.md "화면을 만들기 전에 확인한 것 (W-1 분석)"의
// 두 목록("꼭 들어갈 요소", "쓰면 안 되는 표현")을 따른다. 고칠 때 지킬 것:
// - 공공누리 제1유형은 공단이 원본을 그 유형으로 "개방한" 것이라는 꼴로만 적는다.
//   우리 쪽이 그 유형으로 이용을 허락하는 꼴로 적지 않고, 유형 마크 그림과 공단·큐넷의 로고 그림을 쓰지 않는다.
// - 공단·큐넷과 특별한 관계인 것처럼 읽히는 낱말을 쓰지 않는다. `공식`은 공단의 문제지·정답을 가리킬 때만 쓴다.
// - 옮겨 적은 자료라 원문과 다를 수 있다. 원문과 같다고 보증하는 말을 쓰지 않는다.
// - 큐넷으로 가는 링크를 빼지 않는다(온라인에서는 출처 사이트의 링크가 조건이다).

/** 글 한 토막. `href`가 있으면 그 주소로 가는 링크다. */
export interface NoticePart {
  text: string;
  href?: string;
}

/** 문장 하나. 토막을 이어 붙이면 문장이 된다. */
export type NoticeSentence = readonly NoticePart[];

/** 원본이 있는 사이트(큐넷)의 대문. */
export const SOURCE_SITE_URL = "https://www.q-net.or.kr/";

const SOURCE_SITE_LINK: NoticePart = { text: "큐넷(q-net.or.kr)", href: SOURCE_SITE_URL };

/** 출처 표시에 넣을 회차의 값. 모두 회차 폴더의 파일에서 온다(작성자, 자료실, 차수에 붙는 말은 종목 정의의 `attribution`). */
export interface SourceNoticeRound {
  examName: string;
  publisher: string;
  year: number;
  round: number;
  attribution: ExamAttribution;
  onlyStage?: number;
}

/** 받침이 있으면 `이`, 없으면 `가`. 한글로 끝나지 않으면 `이(가)`. */
function subjectParticle(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (Number.isNaN(code) || code < 0 || code > 11171) return "이(가)";
  return code % 28 === 0 ? "가" : "이";
}

/** 저작물 이름의 앞부분. 한 차수만 싣는 종목은 문제지와 정답이 차수마다 따로라 차수까지 적는다. */
function workName(round: SourceNoticeRound): string {
  const stage = round.onlyStage === undefined ? "" : ` ${round.onlyStage}차`;
  return `${round.year}년 제${round.round}회 ${round.examName}${stage}`;
}

/**
 * 회차 쪽의 출처 표시. 문장 둘이다.
 * 기관, 저작물 이름(시험문제지·최종정답), 작성 연도, 유형, 작성자, 옮겨 적은 자료라는 말 /
 * 원본이 있는 곳과 그리로 가는 링크, 무료로 받을 수 있다는 말.
 */
export function sourceNotice(round: SourceNoticeRound): NoticeSentence[] {
  const work = workName(round);
  const publisher = `${round.publisher}${subjectParticle(round.publisher)}`;
  return [
    [
      {
        text: `이 회차의 문제와 정답은 ${publisher} ${round.year}년에 작성하여 공공누리 제1유형으로 개방한 「${work} 시험문제지」와 「${work} 최종정답」(작성자: ${round.attribution.author})을 옮겨 적은 것입니다.`,
      },
    ],
    [
      { text: `원본은 ${round.publisher} ` },
      SOURCE_SITE_LINK,
      { text: `의 ${round.attribution.archive}에서 무료로 내려받을 수 있습니다.` },
    ],
  ];
}

/**
 * 문항마다 붙는 출처 한 줄. 예: `출처: 2026년 제37회 공인중개사 1차 1교시 12번, 한국산업인력공단`.
 * 교시 이름을 쓰지 않는 해의 교시면 `… 2차 12번, …`이다.
 */
export function questionSource(
  round: SourceNoticeRound,
  session: { stage: number; period: number; periodNames?: false },
  number: number,
): string {
  return `출처: ${questionTitle(round, session, number)}, ${round.publisher}`;
}

/** 문항 쪽의 정답 옆에 붙는 글: 공단이 공개한 최종정답을 옮겨 적은 것이라는 말. */
export function answerSource(round: SourceNoticeRound): string {
  const publisher = `${round.publisher}${subjectParticle(round.publisher)}`;
  return `${publisher} 공개한 「${workName(round)} 최종정답」을 옮겨 적은 것입니다.`;
}

/** 문항 쪽의 채점에 붙는 글: 공단의 채점이 아니라는 말. */
export function gradingNotice(round: SourceNoticeRound): string {
  return `채점은 이 사이트가 한 것입니다. ${round.publisher}의 공식 채점이 아닙니다.`;
}

/** 결과 화면의 글: 공단의 채점이 아니라는 말, 정답의 출처와 큐넷 링크, 그 차수에만 붙는 말(있을 때). */
export function resultNotices(round: SourceNoticeRound, stage: number): NoticeSentence[] {
  const stageNote = round.attribution.stageNotes?.[stage];
  return [
    ...(stageNote === undefined ? [] : [[{ text: stageNote }]]),
    [{ text: `점수와 판정은 이 사이트가 셈한 것입니다. ${round.publisher}의 공식 채점 결과가 아닙니다.` }],
    [
      { text: `정답의 출처: ${workName(round)} 최종정답, ${round.publisher} ` },
      SOURCE_SITE_LINK,
    ],
  ];
}

/** 모든 쪽의 꼬리말. 문장 셋이다: 운영 주체가 공단이 아니다 / 옮겨 적은 자료라 원문과 다를 수 있다 / 공식 자료는 큐넷에서 확인한다. */
export const FOOTER_NOTICES: readonly NoticeSentence[] = [
  [{ text: "이 사이트는 한국산업인력공단이 운영하는 곳이 아닙니다." }],
  [{ text: "실린 문제와 정답은 공단이 공개한 자료를 옮겨 적은 것이라 원문과 다를 수 있습니다." }],
  [{ text: "공식 문제지와 최종정답은 " }, SOURCE_SITE_LINK, { text: "에서 확인하세요." }],
];
