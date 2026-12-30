import { periodLabel } from "../content/fields.ts";
import { parseRichText, type Passing, type Question } from "../content/index.ts";
import type { Access } from "./access.ts";

// 화면에 찍는 짧은 글. 값과 낱말을 한 문자열로 만들어 준다.
// 화면 조각에서 `{year}년 제{round}회`처럼 따로 넣으면 미리 만든 HTML에 `<!-- -->`가 끼어
// `2026년 제37회` 같은 글자열이 이어지지 않는다(docs/facts.md "화면을 만들기 전에 확인한 것").
// 이 모듈은 파일을 읽지 않는다.

/** `2026년 제37회`. */
export function roundTitle(round: { year: number; round: number }): string {
  return `${round.year}년 제${round.round}회`;
}

/** 종목 홈의 제목 `공인중개사 기출문제`. 한 차수만 싣는 종목이면 `주택관리사보 1차 기출문제`. */
export function examTitle({ name, onlyStage }: { name: string; onlyStage?: number }): string {
  return `${name}${onlyStage === undefined ? "" : ` ${onlyStage}차`} 기출문제`;
}

/** 한 차수만 싣는 종목의 표시 `1차 전용`. */
export function onlyStageLabel(stage: number): string {
  return `${stage}차 전용`;
}

/** 한 차수만 싣는다고 알리는 글. */
export function onlyStageNotice(stage: number): string {
  return `${onlyStageLabel(stage)}입니다. ${stage === 1 ? "2차" : "다른 차수의"} 시험 문제는 싣지 않았습니다.`;
}

/** `1차 1교시`. 교시 이름을 쓰지 않는 해(`periodNames: false`)의 교시면 `1차`. */
export function sessionTitle(session: { stage: number; period: number; periodNames?: false }): string {
  if (session.periodNames === false) return `${session.stage}차`;
  return periodLabel(session.stage, session.period);
}

/** 문항의 이름 `2026년 제37회 공인중개사 1차 1교시 12번`. */
export function questionTitle(
  round: { year: number; round: number; examName: string },
  session: { stage: number; period: number; periodNames?: false },
  number: number,
): string {
  return `${roundTitle(round)} ${round.examName} ${sessionTitle(session)} ${number}번`;
}

/** 검색 결과에 나오는 설명의 길이. 네이버가 권하는 80자다(docs/facts.md W-4 분석 "질문 5"). */
const DESCRIPTION_LENGTH = 80;

/**
 * 문항 쪽의 설명: 교시, 번호, 과목 이름 뒤에 지문의 앞부분을 잇는다. 글자만 있고 태그와 TeX가 없다.
 * 수식은 글자로 옮기지 않고 그 앞에서 끊는다. 교시와 번호가 앞에 있어 문항마다 다르다.
 */
export function questionDescription(
  session: { stage: number; period: number; periodNames?: false },
  subjectName: string,
  { number, stem }: Pick<Question, "number" | "stem">,
): string {
  const parsed = parseRichText(stem);
  let text = "";
  let cut = false;
  for (const node of parsed.ok ? parsed.nodes : []) {
    cut = node.type === "math";
    if (node.type === "math") break;
    text += node.text;
  }
  const whole = `${sessionTitle(session)} ${number}번 ${subjectName}. ${text}`.replaceAll(/\s+/g, " ").trim();
  if (!cut && whole.length <= DESCRIPTION_LENGTH) return whole;
  return `${whole.slice(0, DESCRIPTION_LENGTH - 1).trimEnd()}…`;
}

/** `200문항`. */
export function questionCountLabel(count: number): string {
  return `${count}문항`;
}

/** `1개 회차`. */
export function roundCountLabel(count: number): string {
  return `${count}개 회차`;
}

/** `100분`. */
export function minutesLabel(minutes: number): string {
  return `${minutes}분`;
}

/** `1~40번`. */
export function numberRangeLabel(range: { from: number; to: number }): string {
  return `${range.from}~${range.to}번`;
}

/** `과목마다 100점 만점에 40점 이상, 전 과목 평균 60점 이상`. 차수별로 묶는 방법은 말하지 않는다(종목 정의에 없다). */
export function passingLabel(passing: Passing): string {
  return `과목마다 ${passing.subjectFullScore}점 만점에 ${passing.subjectMin}점 이상, 전 과목 평균 ${passing.averageMin}점 이상`;
}

/** 회차를 셋으로 가르는 표시의 글자. 색이 없어도 글자로 구분된다. */
export function accessLabel(access: Access): string {
  return { free: "무료", pass: "이용권", unopened: "아직 열지 않음" }[access];
}

/** 주소 `/<종목>`. */
export function examPath(examId: string): string {
  return `/${examId}`;
}

/** 기록 쪽의 주소 `/<종목>/record`. 연도는 숫자라 회차의 주소와 부딪치지 않는다. */
export function recordPath(examId: string): string {
  return `${examPath(examId)}/record`;
}

/** 주소 `/<종목>/<연도>`. */
export function roundPath(round: { examId: string; year: number }): string {
  return `/${round.examId}/${round.year}`;
}

/** 주소의 교시 마디 `<차수>-<교시>`(예: `1-1`). 교시 파일의 이름과 같다. */
export function sessionSegment(session: { stage: number; period: number }): string {
  return `${session.stage}-${session.period}`;
}

/** 주소 `/<종목>/<연도>/<차수>-<교시>`. */
export function sessionPath(
  round: { examId: string; year: number },
  session: { stage: number; period: number },
): string {
  return `${roundPath(round)}/${sessionSegment(session)}`;
}

/** 푸는 화면의 주소 `/<종목>/<연도>/<차수>-<교시>/cbt`. */
export function cbtPath(
  round: { examId: string; year: number },
  session: { stage: number; period: number },
): string {
  return `${sessionPath(round, session)}/cbt`;
}

/** 문항 쪽의 주소 `/<종목>/<연도>/<차수>-<교시>/<번호>`. 번호에 0을 붙이지 않는다. */
export function questionPath(
  round: { examId: string; year: number },
  session: { stage: number; period: number },
  number: number,
): string {
  return `${sessionPath(round, session)}/${number}`;
}

/** 정답 파일의 주소 `/<종목>/<연도>/<차수>-<교시>/answers.json`. 푸는 화면이 제출한 뒤에만 받는다. */
export function answersPath(
  round: { examId: string; year: number },
  session: { stage: number; period: number },
): string {
  return `${sessionPath(round, session)}/answers.json`;
}
