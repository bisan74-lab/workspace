import { type ReactNode, type RefObject, useId, useRef } from "react";
import { BUTTON } from "./button";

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
      className="m-auto max-h-[85dvh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto overscroll-contain rounded-xl border border-neutral-500 bg-white p-4 text-neutral-900 backdrop:bg-black/50 dark:bg-neutral-950 dark:text-neutral-100"
    >
      <h2 id={titleId} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </dialog>
  );
}

/** 풀이를 지우는 단추와 그 확인 창. 지우면 시작 화면으로 바뀌어 이 단추와 창이 함께 사라진다. */
export function ResetButton({
  label,
  title,
  erased,
  onReset,
}: {
  label: string;
  title: string;
  /** 지워지는 것. `…을 모두 지우고`로 이어진다. */
  erased: string;
  onReset: () => void;
}) {
  const confirm = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" onClick={() => confirm.current?.showModal()} className={`${BUTTON} flex-1`}>
        {label}
      </button>
      <Dialog ref={confirm} title={title}>
        <p className="mt-2 leading-relaxed break-keep">
          {`이 교시의 ${erased}을 모두 지우고 시작 화면으로 갑니다. 지운 것은 되돌릴 수 없습니다.`}
        </p>
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={() => confirm.current?.close()} className={`${BUTTON} flex-1`}>
            돌아가기
          </button>
          <button type="button" onClick={onReset} className={`${BUTTON} flex-1`}>
            모두 지우기
          </button>
        </div>
      </Dialog>
    </>
  );
}
