import { type RefObject, useEffect } from "react";
import { acceptsAll, type Outcome, outcomeOf } from "@/lib/cbt/grade";
import { CHOICE_MARKS } from "../question/marks";

// 채점한 문항의 표시(W-3b). 푸는 화면은 정답을 받은 뒤에만 쓰고, 그 전에는 여기의 글이 화면에 하나도 없다. 문항 쪽(W-4a)도 쓴다.

export const OUTCOME_LABELS: Record<Outcome, string> = { correct: "맞음", wrong: "틀림", unanswered: "답 없음" };

const MINE = "내 답";
const ANSWER = "정답";

/** 보기 줄 끝에 붙는 표시들의 칸. 표로 된 보기는 첫 칸의 번호 아래에 두어 다른 칸의 폭을 줄이지 않는다. */
const PLAIN_MARKS = "ml-auto flex shrink-0 flex-col gap-1";
const TABLE_MARKS = "flex w-0 min-w-full flex-col gap-1";
const MARK = "rounded border border-neutral-900 px-1 text-center text-sm leading-snug whitespace-nowrap dark:border-neutral-100";
const FILLED = "bg-neutral-900 font-bold text-white dark:bg-neutral-100 dark:text-neutral-900";

/**
 * 고른 보기와 정답인 보기에 글자를 붙이고 라디오를 막는다. `key`가 null이면 아무것도 없다.
 * `key`는 정답 파일처럼 문항 번호보다 하나 작은 자리에 정답이 있다. 화면에 있는 문항의 것만 있으면 된다.
 * 보기는 서버에서 그린 것이라 React로 다시 그리지 않고, 고른 답을 칠할 때처럼 화면의 것을 바꿨다가 되돌린다.
 */
export function useGradeMarks(
  form: RefObject<HTMLFormElement | null>,
  key: Readonly<Record<number, readonly number[]>> | null,
  answers: Readonly<Record<number, number>>,
): void {
  useEffect(() => {
    if (key === null) return;
    const undo: (() => void)[] = [];
    form.current?.querySelectorAll<HTMLInputElement>("input[type=radio]").forEach((radio) => {
      const number = Number(radio.name.slice(2));
      const choice = Number(radio.value);
      radio.disabled = true;
      undo.push(() => (radio.disabled = false));

      const texts = [answers[number] === choice ? MINE : "", key[number - 1].includes(choice) ? ANSWER : ""].filter(Boolean);
      if (texts.length === 0) return;
      const name = radio.getAttribute("aria-label") ?? "";
      const label = radio.closest("label");
      const inTable = radio.closest("table") !== null;
      const marks = document.createElement("span");
      marks.dataset.gradeMarks = "";
      marks.className = inTable ? TABLE_MARKS : PLAIN_MARKS;
      for (const text of texts) {
        const mark = document.createElement("span");
        mark.className = text === ANSWER ? `${MARK} ${FILLED}` : MARK;
        mark.textContent = text;
        marks.append(mark);
      }
      radio.setAttribute("aria-label", [name, ...texts].join(", "));
      if (inTable) label?.classList.add("flex-wrap");
      label?.append(marks);
      undo.push(() => {
        radio.setAttribute("aria-label", name);
        if (inTable) label?.classList.remove("flex-wrap");
        marks.remove();
      });
    });
    return () => undo.forEach((step) => step());
  }, [form, key, answers]);
}

const marksOf = (accepted: readonly number[]) => accepted.map((number) => CHOICE_MARKS[number - 1]).join(", ");

/** 정답만 적은 글(문항 쪽). `정답 ③`, `정답 ②, ④ (복수 정답)`, `전항 정답`. */
export function answerText(accepted: readonly number[]): string {
  if (acceptsAll(accepted)) return "전항 정답";
  return `${ANSWER} ${marksOf(accepted)}${accepted.length > 1 ? " (복수 정답)" : ""}`;
}

/** 문항 하나의 채점을 한 줄로 적은 글. 예: `틀림: 내 답 ②, 정답 ③`. 막힌 라디오에는 초점이 가지 않아 보기 밖에도 적는다. */
export function gradeText(accepted: readonly number[], choice: number | undefined): string {
  const mine = choice === undefined ? `${MINE} 없음` : `${MINE} ${CHOICE_MARKS[choice - 1]}`;
  const marks = marksOf(accepted);
  const answer = acceptsAll(accepted)
    ? "전항 정답(어느 보기를 골라도 맞음)"
    : accepted.length > 1
      ? `복수 정답 ${marks}(하나만 골라도 맞음)`
      : `${ANSWER} ${marks}`;
  return `${OUTCOME_LABELS[outcomeOf(accepted, choice)]}: ${mine}, ${answer}`;
}
