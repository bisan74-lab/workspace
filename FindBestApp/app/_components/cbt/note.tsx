import Link from "next/link";
import { type MouseEvent, type ReactNode, useId, useRef } from "react";
import { flushSync } from "react-dom";
import type { RecordSession, SubjectRecord } from "@/lib/cbt/record";
import { BUTTON } from "./button";

const TILE = "flex min-h-12 items-center justify-center border border-neutral-400 text-sm tabular-nums dark:border-neutral-600";
const PRESSED = "active:bg-neutral-100 dark:active:bg-neutral-800";

/** 오답노트의 한 교시(W-5b). 과목마다 틀린 문항과 답하지 않은 문항의 번호가 있고, 번호는 문항 쪽으로 간다. 기준이 되는 풀이는 과목마다 다를 수 있다. */
export function NoteSession({
  session,
  subjects: records,
  undo,
  onRemove,
  onRestore,
}: {
  session: RecordSession;
  subjects: readonly SubjectRecord[];
  /** 마지막으로 뺀 문항과 그것을 되돌리는 줄. 이 교시의 것이 아니면 null이다. */
  undo: { number: number; bar: ReactNode } | null;
  onRemove: (number: number) => void;
  /** 이 교시에서 뺀 문항을 모두 되돌린다. */
  onRestore: () => void;
}) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const { title, sessionPath, cbtPath } = session;
  const subjects = records.flatMap(({ subject, last, missed, removed }) => {
    if (last === undefined) return [];
    const lists = [
      { name: "틀린 문항", numbers: missed?.filter((number) => number in last.answers) ?? [] },
      { name: "답하지 않은 문항", numbers: missed?.filter((number) => !(number in last.answers)) ?? [] },
    ];
    return [{ ...subject, missed, removed, lists }];
  });
  const removed = subjects.flatMap((subject) => subject.removed);
  const missedCount = subjects.reduce((sum, { missed }) => sum + (missed?.length ?? 0), 0);
  // 되돌리는 줄은 화면 아래에 붙어 보이지만, 글쇠로 바로 닿게 뺀 뒤 초점이 가는 것(다음 문항, 없으면 제목)의 바로 뒤에 둔다.
  const order = subjects.flatMap(({ lists }) => lists.flatMap(({ numbers }) => numbers));
  const left = order.filter((number) => !removed.includes(number));
  const undoAt = undo === null ? undefined : order.slice(order.indexOf(undo.number) + 1).find((number) => left.includes(number));

  /** 누른 단추가 사라지므로 초점을 이 교시의 다음 문항으로, 없으면 제목으로 보낸다. */
  function remove(event: MouseEvent<HTMLButtonElement>, number: number): void {
    const buttons = Array.from(event.currentTarget.closest("section[data-note]")?.querySelectorAll<HTMLElement>("[data-remove]") ?? []);
    const next = buttons[buttons.indexOf(event.currentTarget) + 1] ?? heading.current;
    const button = event.currentTarget;
    flushSync(() => onRemove(number));
    if (!button.isConnected) next?.focus();
  }

  return (
    <section data-note="" aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} ref={heading} tabIndex={-1} className="font-semibold">
        {title}
      </h3>
      {undoAt === undefined ? undo?.bar : null}
      {sessionPath === null && left.length > 0 ? (
        <p className="text-sm leading-relaxed">지금은 문항을 열 수 없는 회차라 번호만 보입니다.</p>
      ) : null}
      {subjects.some(({ missed }) => missed === null) ? (
        <>
          <p className="leading-relaxed">
            {cbtPath === null
              ? "이 풀이는 점수만 남아 있어 틀린 문항의 번호를 알 수 없습니다."
              : "이 풀이는 점수만 남아 있습니다. 이 교시의 결과 화면을 열면 틀린 문항의 번호가 채워집니다. 결과 화면이 없으면 다음에 풀고 제출할 때 채워집니다."}
          </p>
          {cbtPath === null ? null : (
            <Link
              href={cbtPath}
              prefetch={false}
              className={`${BUTTON} text-center`}
            >
              {`${title} 결과 화면 열기`}
            </Link>
          )}
        </>
      ) : left.length === 0 ? (
        <p>{missedCount === 0 ? "틀린 문항이 없습니다." : "노트에 남은 문항이 없습니다."}</p>
      ) : null}
      {subjects.map(({ name: subject, from, lists }) => {
        const own = lists
          .map((list) => ({ ...list, numbers: list.numbers.filter((number) => !removed.includes(number)) }))
          .filter(({ numbers }) => numbers.length > 0);
        return own.length === 0 ? null : (
          <section key={from} aria-label={`${title} ${subject}`} className="flex flex-col gap-2">
            <h4 className="text-sm leading-snug font-semibold">{subject}</h4>
            {own.map(({ name, numbers }) => (
              <div key={name} role="group" aria-label={name} className="flex flex-col gap-1.5">
                <p className="text-sm tabular-nums">{`${name} ${numbers.length}개`}</p>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,7rem),1fr))] gap-1.5">
                  {numbers.map((number) => {
                    const question = `${title} ${number}번`;
                    return (
                      <li key={number} className="flex">
                        {sessionPath === null ? (
                          <span className={`${TILE} grow rounded-l-lg`}>{`${number}번`}</span>
                        ) : (
                          <Link
                            href={`${sessionPath}/${number}`}
                            prefetch={false}
                            aria-label={question}
                            className={`${TILE} ${PRESSED} grow rounded-l-lg font-semibold underline underline-offset-4`}
                          >
                            {`${number}번`}
                          </Link>
                        )}
                        <button
                          type="button"
                          data-remove={question}
                          aria-label={`${question} 빼기`}
                          onClick={(event) => remove(event, number)}
                          className={`${TILE} ${PRESSED} min-w-12 rounded-r-lg border-l-0 px-2`}
                        >
                          빼기
                        </button>
                        {number === undoAt ? undo?.bar : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        );
      })}
      {removed.length === 0 ? null : (
        <button
          type="button"
          onClick={(event) => {
            const button = event.currentTarget;
            flushSync(onRestore);
            if (!button.isConnected) heading.current?.focus();
          }}
          className={`${BUTTON} text-center`}
        >
          {`뺀 문항 ${removed.length}개 다시 넣기`}
        </button>
      )}
    </section>
  );
}
