import { type ReactNode, type RefObject, useId, useRef } from "react";
import type { Recorded } from "@/lib/cbt/log";
import { BUTTON, DIALOG_BUTTONS } from "./button";

/** 창 하나. Esc로 닫히고 초점이 연 단추로 돌아가는 것은 `showModal()`이 한다. */
export function Dialog({
  ref,
  title,
  onClose,
  children,
}: {
  ref: RefObject<HTMLDialogElement | null>;
  title: string;
  onClose?: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto max-h-[85dvh] w-[calc(100%-1.5rem)] max-w-page overflow-y-auto overscroll-contain rounded-xl border border-neutral-500 bg-white p-4 text-neutral-900 backdrop:bg-black/50 dark:bg-neutral-950 dark:text-neutral-100"
    >
      <h2 id={titleId} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </dialog>
  );
}

/** 누르면 확인 창이 뜨는 단추. 받아들이면 화면이 바뀌어 이 단추와 창이 함께 사라진다. 일이 되지 않아 남았으면 창을 닫는다. */
export function ConfirmButton({
  label,
  title,
  text,
  confirmLabel,
  onConfirm,
}: {
  label: string;
  title: string;
  text: string;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  const confirm = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" onClick={() => confirm.current?.showModal()} className={`${BUTTON} flex-1`}>
        {label}
      </button>
      <Dialog ref={confirm} title={title}>
        <p className="mt-2 leading-relaxed break-keep">{text}</p>
        <div className={DIALOG_BUTTONS}>
          <button type="button" onClick={() => confirm.current?.close()} className={BUTTON}>
            돌아가기
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              confirm.current?.close();
            }}
            className={BUTTON}
          >
            {confirmLabel}
          </button>
        </div>
      </Dialog>
    </>
  );
}

/** 풀이를 지우는 단추와 그 확인 창. 지우면 시작 화면으로 바뀐다. */
export function ResetButton({
  label,
  title,
  erased,
  recorded = "none",
  onReset,
}: {
  label: string;
  title: string;
  /** 지워지는 것. `…을 모두 지우고`로 이어진다. */
  erased: string;
  /** 지난 풀이에 적힌 결과인가. 풀이가 적혔으면 잃는 것이 없으므로 지운다고 말하지 않는다. */
  recorded?: Recorded;
  onReset: () => void;
}) {
  return (
    <ConfirmButton
      label={label}
      title={title}
      text={
        {
          graded: "이번 결과는 지난 풀이에 남습니다. 답을 비우고 시작 화면으로 갑니다.",
          ungraded:
            "이번 풀이는 지난 풀이에 남고, 점수는 다음에 이 교시를 채점할 때 함께 채점됩니다. 답을 비우고 시작 화면으로 갑니다.",
          none: `이 교시의 ${erased}을 모두 지우고 시작 화면으로 갑니다. 지운 것은 되돌릴 수 없습니다.`,
        }[recorded]
      }
      confirmLabel={recorded === "none" ? "모두 지우기" : "시작 화면으로"}
      onConfirm={onReset}
    />
  );
}
