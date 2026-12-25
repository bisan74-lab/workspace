import { type ReactNode, type RefObject, useId, useRef } from "react";
import type { Subject } from "@/lib/content";
import { CHOICE_MARKS } from "../question/marks";
import { BUTTON } from "./button";

/** 창 하나. Esc로 닫히고 초점이 연 단추로 돌아가는 것은 `showModal()`이 한다. */
function Dialog({ ref, title, children }: { ref: RefObject<HTMLDialogElement | null>; title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="m-auto max-h-[85dvh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto overscroll-contain rounded-xl border border-neutral-500 bg-white p-4 text-neutral-900 backdrop:bg-black/50 dark:bg-neutral-950 dark:text-neutral-100"
    >
      <h2 id={titleId} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </dialog>
  );
}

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
  const confirm = useRef<HTMLDialogElement>(null);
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
          <button type="button" onClick={() => confirm.current?.showModal()} className={`${BUTTON} flex-1`}>
            처음부터
          </button>
          <button type="button" onClick={() => sheet.current?.close()} className={`${BUTTON} flex-1`}>
            닫기
          </button>
        </div>
      </Dialog>
      <Dialog ref={confirm} title="처음부터 풀까요?">
        <p className="mt-2 leading-relaxed break-keep">이 교시에서 고른 답을 모두 지우고 1번으로 갑니다. 지운 답은 되돌릴 수 없습니다.</p>
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={() => confirm.current?.close()} className={`${BUTTON} flex-1`}>
            돌아가기
          </button>
          <button
            type="button"
            onClick={() => {
              confirm.current?.close();
              sheet.current?.close();
              onReset();
            }}
            className={`${BUTTON} flex-1`}
          >
            모두 지우기
          </button>
        </div>
      </Dialog>
    </>
  );
}
