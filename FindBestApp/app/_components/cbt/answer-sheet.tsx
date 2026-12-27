import { useRef } from "react";
import { type AnswerKey, isSkipped, numbersWith, outcomeOf, solvedNumbersWith } from "@/lib/cbt/grade";
import type { Subject } from "@/lib/content";
import { CHOICE_MARKS } from "../question/marks";
import { BUTTON, DIALOG_BUTTONS } from "./button";
import { Dialog, ResetButton } from "./dialog";
import { OUTCOME_LABELS } from "./review";

/** 채점한 문항의 번호 아래에 고른 답과 함께 놓는 기호. */
const OUTCOME_SIGNS = { correct: " ○", wrong: " ×", unanswered: "" };

/**
 * 답안 표를 여는 단추와 그 창. 풀 때는 창 안에 "처음부터"와 그 확인 창이 있다.
 * 채점한 것을 다시 볼 때는(`answerKey`) 문항마다 맞음·틀림·답 없음이 있고, 지우는 단추는 결과 화면에만 둔다.
 * 그때 풀지 않은 과목은 번호만 두고, 수에서는 결과 화면과 같게 뺀다. 푸는 동안에는 아직 풀 수 있으므로 가르지 않는다.
 */
export function AnswerSheet({
  subjects,
  answers,
  current,
  answerKey,
  disabled,
  onPick,
  onReset,
}: {
  subjects: readonly Subject[];
  answers: Readonly<Record<number, number>>;
  current: number;
  answerKey: AnswerKey | null;
  disabled: boolean;
  onPick: (number: number) => void;
  onReset: () => void;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const total = subjects.reduce((sum, { from, to }) => sum + to - from + 1, 0);
  const answered = Object.keys(answers).length;
  const correct = answerKey === null ? 0 : numbersWith(answerKey, answers, ["correct"]).length;
  const unanswered = answerKey === null ? 0 : solvedNumbersWith(subjects, answerKey, answers, ["unanswered"]).length;
  const skipped = answerKey === null ? [] : subjects.filter((subject) => isSkipped(subject, answers));

  function open(): void {
    sheet.current?.showModal();
    // 80번까지 Tab으로 가지 않아도 되게, 보고 있는 문항에서 시작한다.
    sheet.current?.querySelector<HTMLElement>("[aria-current]")?.focus();
  }

  return (
    <>
      <button type="button" disabled={disabled} onClick={open} className={`${BUTTON} flex-2 flex-col leading-tight`}>
        <span>답안 표</span> <span className="text-sm font-normal tabular-nums">{answerKey === null ? `${answered}/${total} 답함` : `${correct}/${answered + unanswered} 맞음`}</span>
      </button>
      <Dialog ref={sheet} title="답안 표">
        <p className="mt-1 text-sm tabular-nums">
          {answerKey === null
            ? `답한 문항 ${answered}개, 남은 문항 ${total - answered}개`
            : `맞은 문항 ${correct}개, 틀린 문항 ${answered - correct}개, 답하지 않은 문항 ${unanswered}개`}
        </p>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          {answerKey === null
            ? "답하지 않은 문항은 번호 아래가 –입니다."
            : "번호 아래는 고른 답과 채점입니다. 맞음\u00a0○, 틀림\u00a0×, 답\u00a0없음\u00a0–"}
          {/* 앞 문장이 "답 없음 –"로 끝난다. 이어 적으면 –가 이 문장의 기호로 읽힌다. */}
          {skipped.length === 0 ? null : <span className="block">풀지 않은 과목은 번호만 있습니다.</span>}
        </p>
        {subjects.map((subject) => {
          const { name, from, to } = subject;
          const left = skipped.includes(subject);
          return (
            <section key={from} aria-label={name} className="mt-4 flex flex-col gap-2">
              <h3 className="text-sm leading-snug font-semibold break-keep">{left ? `${name}: 풀지 않음` : name}</h3>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(3.25rem,1fr))] gap-1.5">
                {Array.from({ length: to - from + 1 }, (_, i) => from + i).map((number) => {
                  const choice = answers[number];
                  const here = number === current;
                  const outcome = answerKey === null ? null : outcomeOf(answerKey[number - 1], choice);
                  const picked = left ? "풀지 않음" : choice === undefined ? OUTCOME_LABELS.unanswered : `${choice}번 고름`;
                  const graded = outcome === null || outcome === "unanswered" ? "" : `, ${OUTCOME_LABELS[outcome]}`;
                  return (
                    <button
                      key={number}
                      type="button"
                      aria-label={`${number}번, ${picked}${graded}`}
                      aria-current={here ? "true" : undefined}
                      onClick={() => {
                        sheet.current?.close();
                        onPick(number);
                      }}
                      className={`flex min-h-13 flex-col items-center justify-center rounded-lg border leading-tight tabular-nums active:bg-neutral-100 dark:active:bg-neutral-800 ${here ? "border-neutral-900 font-bold ring-2 ring-neutral-900 dark:border-neutral-100 dark:ring-neutral-100" : "border-neutral-400 dark:border-neutral-600"}`}
                    >
                      <span className="text-sm">{number}</span>
                      {left ? null : (
                        <span className="whitespace-nowrap">
                          {choice === undefined ? "–" : `${CHOICE_MARKS[choice - 1]}${outcome === null ? "" : OUTCOME_SIGNS[outcome]}`}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
        <div className={DIALOG_BUTTONS}>
          {answerKey === null ? (
            <ResetButton label="처음부터" title="처음부터 풀까요?" erased="고른 답과 시간" onReset={onReset} />
          ) : null}
          <button type="button" onClick={() => sheet.current?.close()} className={BUTTON}>
            닫기
          </button>
        </div>
      </Dialog>
    </>
  );
}
