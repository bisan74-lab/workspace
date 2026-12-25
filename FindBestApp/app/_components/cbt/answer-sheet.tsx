import { useRef } from "react";
import type { Subject } from "@/lib/content";
import { CHOICE_MARKS } from "../question/marks";
import { BUTTON } from "./button";
import { Dialog, ResetButton } from "./dialog";

/** 답안 표를 여는 단추와 그 창. 창 안에 "처음부터"와 그 확인 창이 있다. */
export function AnswerSheet({
  subjects,
  answers,
  current,
  disabled,
  onPick,
  onReset,
}: {
  subjects: readonly Subject[];
  answers: Readonly<Record<number, number>>;
  current: number;
  disabled: boolean;
  onPick: (number: number) => void;
  onReset: () => void;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const total = subjects.reduce((sum, { from, to }) => sum + to - from + 1, 0);
  const answered = Object.keys(answers).length;

  function open(): void {
    sheet.current?.showModal();
    // 80번까지 Tab으로 가지 않아도 되게, 보고 있는 문항에서 시작한다.
    sheet.current?.querySelector<HTMLElement>("[aria-current]")?.focus();
  }

  return (
    <>
      <button type="button" disabled={disabled} onClick={open} className={`${BUTTON} flex-2 flex-col leading-tight`}>
        <span>답안 표</span> <span className="text-sm font-normal tabular-nums">{`${answered}/${total} 답함`}</span>
      </button>
      <Dialog ref={sheet} title="답안 표">
        <p className="mt-1 text-sm tabular-nums">{`답한 문항 ${answered}개, 남은 문항 ${total - answered}개`}</p>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">답하지 않은 문항은 번호 아래가 –입니다.</p>
        {subjects.map(({ name, from, to }) => (
          <section key={from} aria-label={name} className="mt-4 flex flex-col gap-2">
            <h3 className="text-sm leading-snug font-semibold break-keep">{name}</h3>
            <div className="grid grid-cols-5 gap-1.5">
              {Array.from({ length: to - from + 1 }, (_, i) => from + i).map((number) => {
                const choice = answers[number];
                const here = number === current;
                return (
                  <button
                    key={number}
                    type="button"
                    aria-label={`${number}번, ${choice === undefined ? "답 없음" : `${choice}번 고름`}`}
                    aria-current={here ? "true" : undefined}
                    onClick={() => {
                      sheet.current?.close();
                      onPick(number);
                    }}
                    className={`flex min-h-13 flex-col items-center justify-center rounded-lg border leading-tight tabular-nums active:bg-neutral-100 dark:active:bg-neutral-800 ${here ? "border-neutral-900 font-bold ring-2 ring-neutral-900 dark:border-neutral-100 dark:ring-neutral-100" : "border-neutral-400 dark:border-neutral-600"}`}
                  >
                    <span className="text-sm">{number}</span>
                    <span>{choice === undefined ? "–" : CHOICE_MARKS[choice - 1]}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        <div className="mt-4 flex gap-2">
          <ResetButton label="처음부터" title="처음부터 풀까요?" erased="고른 답과 시간" onReset={onReset} />
          <button type="button" onClick={() => sheet.current?.close()} className={`${BUTTON} flex-1`}>
            닫기
          </button>
        </div>
      </Dialog>
    </>
  );
}
