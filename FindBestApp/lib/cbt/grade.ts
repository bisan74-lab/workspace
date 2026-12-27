import type { Passing, Subject } from "../content/index.ts";

// 채점(W-3a, W-3b). 브라우저에서 도는 순수 함수만 둔다. 과목·만점·기준값은 모두 받은 것을 쓴다.
//
// - 고른 답이 그 문항의 정답에 들어 있으면 맞다(복수 정답은 그 가운데 하나, 전항 정답은 아무거나).
// - 답하지 않은 문항은 틀린 것으로 친다. 전항 정답인 문항도 그렇다. 공단이 그런 문항을 어떻게 채점하는지는 확인하지 못했으므로
//   (docs/facts.md "질문 6. 채점의 사실") 몇 개인지 세어 화면이 알리게 한다.
// - 한 교시의 과목 가운데 풀지 않은 것(`isSkipped`, W-14)에는 점수도 판정도 없다. 저장에 표시하지 않고 답에서 셈한다.

/** 정답 파일의 `answers`. 문항 번호 순이고, 문항마다 맞는 것으로 치는 보기 번호들이다. */
export type AnswerKey = readonly (readonly number[])[];

/** 채점해서 저장하는 값. 점수와 판정은 여기서 다시 셈한다. */
export interface Result {
  /** 과목 순서대로 맞은 문항 수. */
  correct: readonly number[];
  /** 전항 정답인데 답하지 않아 틀린 것으로 센 문항 수. 풀지 않은 과목의 것은 세지 않는다. */
  voidUnanswered: number;
}

export interface SubjectScore {
  name: string;
  correct: number;
  count: number;
  score: number;
  /** 과락인가(과목마다 넘어야 하는 점수보다 낮은가). */
  failed: boolean;
  /** 풀지 않은 과목인가. 그러면 점수와 과락은 뜻이 없다. */
  skipped: boolean;
}

export interface Judgement {
  average: number;
  passed: boolean;
}

/** 문항 하나의 채점. 답하지 않은 문항은 점수에서는 틀린 것과 같고 화면에서는 따로 보인다. */
export type Outcome = "correct" | "wrong" | "unanswered";

const CHOICES = [1, 2, 3, 4, 5];

/** 전항 정답인가(어느 보기를 골라도 맞는가). */
export function acceptsAll(accepted: readonly number[]): boolean {
  return CHOICES.every((choice) => accepted.includes(choice));
}

export function outcomeOf(accepted: readonly number[], choice: number | undefined): Outcome {
  if (choice === undefined) return "unanswered";
  return accepted.includes(choice) ? "correct" : "wrong";
}

const inSubject = ({ from, to }: Subject) => (number: number) => number >= from && number <= to;

/**
 * 풀지 않은 과목인가: 그 과목의 답이 하나도 없고 같은 교시의 다른 과목에는 답이 있는 것. `answers`는 그 교시의 것이다.
 * 답이 하나도 없는 풀이에는 풀지 않은 과목이 없다(모두 0점이다).
 */
export function isSkipped(subject: Subject, answers: Readonly<Record<number, number>>): boolean {
  const answered = Object.keys(answers).map(Number);
  return answered.length > 0 && !answered.some(inSubject(subject));
}

/** 그 채점이 나온 문항의 번호들. 풀지 않은 과목의 것도 들어 있다. */
export function numbersWith(
  key: AnswerKey,
  answers: Readonly<Record<number, number>>,
  outcomes: readonly Outcome[],
): number[] {
  return key.flatMap((accepted, i) => (outcomes.includes(outcomeOf(accepted, answers[i + 1])) ? [i + 1] : []));
}

/** 푼 과목에서 그 채점이 나온 문항의 번호들. 다시 볼 문항을 고를 때 쓴다. */
export function solvedNumbersWith(
  subjects: readonly Subject[],
  key: AnswerKey,
  answers: Readonly<Record<number, number>>,
  outcomes: readonly Outcome[],
): number[] {
  const numbers = numbersWith(key, answers, outcomes);
  return subjects.flatMap((subject) => (isSkipped(subject, answers) ? [] : numbers.filter(inSubject(subject))));
}

/** 받은 정답 파일을 읽는다. 꼴이 다르거나 정답 수가 문항 수와 다르면 null이다(모자란 정답으로 채점하지 않는다). */
export function parseAnswerKey(value: unknown, questionCount: number): AnswerKey | null {
  const answers: unknown = typeof value === "object" && value !== null && "answers" in value ? value.answers : null;
  if (!Array.isArray(answers) || answers.length !== questionCount) return null;
  const isAccepted = (accepted: unknown): accepted is number[] =>
    Array.isArray(accepted) && accepted.length > 0 && accepted.every((choice) => CHOICES.includes(choice));
  return answers.every(isAccepted) ? answers : null;
}

export function gradeAnswers(
  subjects: readonly Subject[],
  answers: Readonly<Record<number, number>>,
  key: AnswerKey,
): Result {
  const correct = numbersWith(key, answers, ["correct"]);
  const unanswered = solvedNumbersWith(subjects, key, answers, ["unanswered"]);
  return {
    correct: subjects.map((subject) => correct.filter(inSubject(subject)).length),
    voidUnanswered: unanswered.filter((number) => acceptsAll(key[number - 1])).length,
  };
}

/** 과목마다의 점수. `answers`는 채점한 답이다. 저장된 결과가 이 과목들의 것이 아니면(과목 수나 문항 수가 맞지 않으면) null이다. */
export function scoreSubjects(
  subjects: readonly Subject[],
  answers: Readonly<Record<number, number>>,
  { correct }: Result,
  passing: Passing,
): SubjectScore[] | null {
  if (correct.length !== subjects.length) return null;
  const scores = subjects.map((subject, i) => {
    const { name, from, to } = subject;
    const count = to - from + 1;
    const score = (correct[i] * passing.subjectFullScore) / count;
    return { name, correct: correct[i], count, score, failed: score < passing.subjectMin, skipped: isSkipped(subject, answers) };
  });
  return scores.every((subject) => subject.correct <= subject.count) ? scores : null;
}

/** 한 차수의 합격 기준. `scores`는 그 차수의 모든 과목이다. 풀지 않은 과목이 있으면 판정하지 않고 null이다. 나눈 평균이 아니라 합으로 견준다(나누면 소수가 끝없이 이어진다). */
export function judgeStage(scores: readonly SubjectScore[], passing: Passing): Judgement | null {
  if (scores.some(({ skipped }) => skipped)) return null;
  const sum = scores.reduce((total, { score }) => total + score, 0);
  return {
    average: sum / scores.length,
    passed: sum >= passing.averageMin * scores.length && !scores.some(({ failed }) => failed),
  };
}

/** 화면에 적는 수. 소수 둘째 자리까지 반올림한다. 견줄 때는 쓰지 않는다. */
export function numberLabel(value: number): string {
  return String(Math.round(value * 100) / 100);
}
