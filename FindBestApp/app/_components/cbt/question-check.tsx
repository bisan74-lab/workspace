"use client";

import Link from "next/link";
import { type ReactNode, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { SessionShape } from "@/lib/cbt/record";
import { type Report, ReportSection } from "../report-section";
import { BUTTON } from "./button";
import { useKeepFocus } from "./keep-focus";
import { pickRow } from "./pick-row";
import { useQuestionNote } from "./question-note";
import { answerText, gradeText, useGradeMarks } from "./review";

// 문항 쪽에서 브라우저가 맡는 일(W-4a): 고른 보기를 채점하고 정답을 편다. 문항은 서버에서 그린 것을 받는다.
// 정답은 처음부터 HTML 안에 접혀 있다. 아무것도 받아 오지 않고, 고른 답과 채점은 저장하지 않는다(푸는 화면의 풀이와 상관없다).
// 채점한 자리에서 다음 문항으로 잇는다(W-15). 오답노트에 있는 문항이면 노트의 다음 문항으로 잇고 노트에서 뺄 수 있다.

const subscribe = () => () => {};
const NO_ANSWERS = {};

export function QuestionCheck({
  number,
  accepted,
  source,
  session,
  sessionPath,
  recordPath,
  next,
  report,
  children,
}: {
  number: number;
  /** 맞는 것으로 치는 보기 번호들. */
  accepted: readonly number[];
  /** 정답 옆에 붙는 글(어디서 옮겨 적었는가). */
  source: string;
  /** 이 문항이 든 교시. 이 브라우저의 그 교시 노트를 읽는 데 쓴다. */
  session: SessionShape;
  /** 교시 쪽의 주소. 뒤에 번호를 붙이면 문항 쪽이다. */
  sessionPath: string;
  recordPath: string;
  /** 노트에 없는 문항을 채점한 뒤에 갈 곳. */
  next: { text: string; path: string };
  /** 오류 신고 링크. 받는 주소가 없는 빌드에는 없다. */
  report?: Report;
  /** 서버에서 그린 문항(보기가 라디오다). */
  children: ReactNode;
}) {
  // 자바스크립트가 붙기 전에는 단추가 듣지 않으므로 꺼 둔다.
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const form = useRef<HTMLFormElement>(null);
  const answer = useRef<HTMLDetailsElement>(null);
  const result = useRef<HTMLParagraphElement>(null);
  /** 채점한 것. 두 값의 꼴은 `useGradeMarks`가 받는 것이다. */
  const [graded, setGraded] = useState<{ key: Record<number, readonly number[]>; answers: Record<number, number> } | null>(null);
  const [asked, setAsked] = useState(false);

  const note = useQuestionNote(session, number);
  const onward =
    note === null
      ? next
      : note.next === null
        ? { text: "오답노트로 가기", path: recordPath }
        : { text: `노트의 다음 문항 ${note.next}번`, path: `${sessionPath}/${note.next}` };
  // "노트에서 빼기"는 다른 탭의 일로 사라질 수 있다.
  const keepFocus = useKeepFocus(() => result.current);

  useGradeMarks(form, graded?.key ?? null, graded?.answers ?? NO_ANSWERS);

  /** 고른 보기는 누를 때 화면에서 읽는다. 자바스크립트가 붙기 전에 고른 것도 그대로 채점된다. */
  const picked = () => form.current?.querySelector<HTMLInputElement>("input:checked") ?? null;

  function grade(): void {
    const radio = picked();
    if (radio === null) {
      setAsked(true);
      return;
    }
    flushSync(() => {
      setAsked(false);
      setGraded({ key: { [number - 1]: accepted }, answers: { [number]: Number(radio.value) } });
    });
    if (answer.current !== null) answer.current.open = true;
    // 누른 단추가 사라진 자리에 결과가 있다. 초점이 가면 낭독기가 읽는다.
    result.current?.focus();
  }

  function retry(): void {
    flushSync(() => setGraded(null));
    const radio = picked();
    // `form.reset()`은 쓰지 않는다: 바로 뒤에 같은 보기를 눌러도 React에 이벤트가 오지 않는다.
    if (radio !== null) radio.checked = false;
    if (answer.current !== null) answer.current.open = false;
    form.current?.querySelector("h2")?.focus({ preventScroll: true });
    form.current?.scrollIntoView();
  }

  const noteLines =
    note === null ? null : (
      <>
        {note.text}
        <br />
        {note.leftText}
      </>
    );

  return (
    <div {...keepFocus} className="flex flex-col gap-4">
      <form
        ref={form}
        autoComplete="off"
        onChange={() => setAsked(false)}
        onClick={pickRow}
        onSubmit={(event) => event.preventDefault()}
        className="scroll-mt-4"
      >
        {/* 라디오에서 Enter를 눌러도 폼이 보내지지 않게 한다. 자바스크립트가 붙기 전에도 듣는다. */}
        <button type="submit" disabled hidden />
        {children}
      </form>
      <div className="flex flex-col gap-2">
        <p role="status" className="font-semibold">
          {asked ? "보기를 먼저 고르세요." : ""}
        </p>
        {graded === null ? (
          // 노트의 글은 브라우저가 저장을 읽은 뒤에 나온다. 단추와 한 줄에 놓아 위아래의 것이 밀리지 않게 한다.
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button type="button" disabled={!ready} onClick={grade} className={`${BUTTON} min-w-24 grow`}>
              채점
            </button>
            {noteLines === null ? null : (
              <p data-noted="" className="text-sm leading-snug">
                {noteLines}
              </p>
            )}
          </div>
        ) : (
          <>
            <p
              ref={result}
              tabIndex={-1}
              data-grade=""
              className="rounded-lg border border-neutral-500 p-3 leading-relaxed font-semibold"
            >
              {gradeText(accepted, graded.answers[number])}
            </p>
            <Link href={onward.path} prefetch={false} className={`${BUTTON} text-center`}>
              {`${onward.text} →`}
            </Link>
            {note === null ? null : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <p role="status" data-noted="" className="min-w-[min(100%,10rem)] flex-1 text-sm leading-snug">
                  {noteLines}
                </p>
                {/* 빼기와 되돌리기가 같은 단추라 눌러도 초점이 남는다. */}
                <button type="button" onClick={note.toggle} className={`${BUTTON} min-w-32 px-3`}>
                  {note.action}
                </button>
              </div>
            )}
            <button type="button" onClick={retry} className={BUTTON}>
              다시 풀기
            </button>
          </>
        )}
        <noscript>
          <p className="leading-relaxed">자바스크립트가 꺼져 있어 채점할 수 없습니다. 정답 보기를 누르면 정답이 나옵니다.</p>
        </noscript>
      </div>
      <details ref={answer} className="rounded-lg border border-neutral-500 dark:border-neutral-400">
        <summary className="min-h-12 cursor-pointer px-3 py-3 text-base font-semibold">정답 보기</summary>
        <div className="flex flex-col gap-1 px-3 pb-3">
          <p data-answer="" className="text-lg font-bold">
            {answerText(accepted)}
          </p>
          <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">{source}</p>
        </div>
      </details>
      {report === undefined ? null : <ReportSection report={report} number={number} />}
    </div>
  );
}
