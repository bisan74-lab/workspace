import { useRef } from "react";
import { isSkipped } from "@/lib/cbt/grade";
import type { Subject } from "@/lib/content";
import { BUTTON, DIALOG_BUTTONS } from "./button";
import { Dialog } from "./dialog";
import { NumberButtons } from "./number-buttons";

/** 풀지 않은 과목이 있으면 이번 채점과 기록에서 빠진다고 미리 말하는 글. 제출할 수 있는 창(확인 창, 시간이 끝났다는 창)마다 놓는다. */
export function SkippedNotice({
  subjects,
  answers,
}: {
  subjects: readonly Subject[];
  answers: Readonly<Record<number, number>>;
}) {
  const skipped = subjects.filter((subject) => isSkipped(subject, answers)).map(({ name }) => name);
  return skipped.length === 0 ? null : (
    <p className="mt-2 leading-relaxed font-semibold break-keep">
      {`풀지 않은 과목은 이번 채점과 기록에서 빠집니다: ${skipped.join(", ")}`}
    </p>
  );
}

/** 제출 단추와 그 확인 창. 답하지 않은 문항의 번호를 누르면 그 문항으로 간다. */
export function SubmitButton({
  subjects,
  answers,
  total,
  disabled,
  onPick,
  onSubmit,
}: {
  subjects: readonly Subject[];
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
        <SkippedNotice subjects={subjects} answers={answers} />
        {/* 답하지 않은 번호가 많아도 바로 보이게 번호보다 앞에 둔다. */}
        <div className={DIALOG_BUTTONS}>
          <button type="button" onClick={() => confirm.current?.close()} className={BUTTON}>
            돌아가기
          </button>
          <button type="button" onClick={onSubmit} className={BUTTON}>
            제출하기
          </button>
        </div>
        {missing.length === 0 ? null : (
          <section aria-label="답하지 않은 문항" className="mt-4 flex flex-col gap-2">
            <h3 className="text-sm font-semibold break-keep">답하지 않은 문항 (누르면 그 문항으로 갑니다)</h3>
            <NumberButtons
              numbers={missing}
              onPick={(number) => {
                confirm.current?.close();
                onPick(number);
              }}
            />
          </section>
        )}
      </Dialog>
    </>
  );
}
