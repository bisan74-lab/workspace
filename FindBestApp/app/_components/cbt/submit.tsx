import { useRef } from "react";
import { BUTTON } from "./button";
import { Dialog } from "./dialog";

/** 제출 단추와 그 확인 창. 답하지 않은 문항의 번호를 누르면 그 문항으로 간다. */
export function SubmitButton({
  answers,
  total,
  disabled,
  onPick,
  onSubmit,
}: {
  answers: Readonly<Record<number, number>>;
  total: number;
  disabled: boolean;
  onPick: (number: number) => void;
  onSubmit: () => void;
}) {
  const confirm = useRef<HTMLDialogElement>(null);
  const missing = Array.from({ length: total }, (_, i) => i + 1).filter((number) => !(number in answers));
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => confirm.current?.showModal()}
        className={`${BUTTON} flex-1`}
      >
        제출
      </button>
      <Dialog ref={confirm} title="제출할까요?">
        <p className="mt-2 tabular-nums">{`답한 문항 ${total - missing.length}개, 답하지 않은 문항 ${missing.length}개`}</p>
        <p className="leading-relaxed break-keep">제출하면 답을 더 고칠 수 없습니다.</p>
        {/* 답하지 않은 번호가 많아도 바로 보이게 번호보다 앞에 둔다. */}
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={() => confirm.current?.close()} className={`${BUTTON} flex-1`}>
            돌아가기
          </button>
          <button type="button" onClick={onSubmit} className={`${BUTTON} flex-1`}>
            제출하기
          </button>
        </div>
        {missing.length === 0 ? null : (
          <section aria-label="답하지 않은 문항" className="mt-4 flex flex-col gap-2">
            <h3 className="text-sm font-semibold break-keep">답하지 않은 문항 (누르면 그 문항으로 갑니다)</h3>
            <div className="grid grid-cols-5 gap-1.5">
              {missing.map((number) => (
                <button
                  key={number}
                  type="button"
                  onClick={() => {
                    confirm.current?.close();
                    onPick(number);
                  }}
                  className="min-h-12 rounded-lg border border-neutral-400 text-sm tabular-nums active:bg-neutral-100 dark:border-neutral-600 dark:active:bg-neutral-800"
                >
                  {`${number}번`}
                </button>
              ))}
            </div>
          </section>
        )}
      </Dialog>
    </>
  );
}
