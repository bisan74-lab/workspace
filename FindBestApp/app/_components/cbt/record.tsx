"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { numberLabel } from "@/lib/cbt/grade";
import {
  createRecordStore,
  type ExamRecord,
  readRecord,
  type RecordSession,
  type SessionRecord,
  type SubjectRate,
  subjectRates,
} from "@/lib/cbt/record";
import type { Passing } from "@/lib/content";
import { BUTTON } from "./button";
import { ConfirmButton } from "./dialog";
import { AttemptItem, dateLabel, VoidUnanswered } from "./history";
import { useKeepFocus } from "./keep-focus";
import { NoteSession } from "./note";

// 기록 쪽에서 브라우저가 맡는 일(W-5b): 이 브라우저에 쌓인 지난 풀이를 읽어 과목별 정답률, 오답노트, 이력을 보인다.
// 아무것도 보내거나 받지 않는다. 문항은 번호로만 잇고 글은 싣지 않는다.

const LINK =
  "flex min-h-12 items-center justify-center rounded-lg border border-neutral-500 px-4 text-base font-semibold active:bg-neutral-100 dark:border-neutral-400 dark:active:bg-neutral-900";
const HEADING = "text-lg font-bold";

/** 마지막에 한 일을 알리는 글. */
interface Notice {
  text: string;
  /** 노트의 일이면 어느 풀이의 것인가. `number`가 있으면 그 문항을 되돌릴 수 있다. */
  about?: { session: RecordSession; at: number; number?: number };
}

export function RecordView({
  examId,
  examName,
  passing,
  free,
  groups,
  sessions,
}: {
  examId: string;
  examName: string;
  passing: Passing;
  /** 무료 회차. 기록이 없을 때 갈 곳이다. */
  free: { title: string; path: string };
  /** 과목 묶음. `RecordSession`의 `group`이 이 차례를 가리킨다. */
  groups: readonly { stage: number; name: string }[];
  /** 목록에 있는 모든 회차의 교시. 연도가 큰 것부터다. */
  sessions: readonly RecordSession[];
}) {
  const [store] = useState(() => createRecordStore(examId));
  const text = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const record = useMemo(
    () => (text ? readRecord(JSON.parse(text), examId, sessions) : null),
    [text, examId, sessions],
  );
  const [lastNotice, setNotice] = useState<Notice | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const keepFocus = useKeepFocus(
    (near) =>
      near?.closest("[data-note]")?.querySelector<HTMLElement>("h3") ??
      root.current?.querySelector<HTMLElement>('[tabindex="-1"]'),
  );

  // 서버에서 그린 HTML과 첫 그리기에는 아무것도 없다. 읽기 전에 기록이 없다고 말하지 않는다.
  if (text === null) return null;
  if (record === null) {
    return (
      <div ref={root} {...keepFocus}>
        <p tabIndex={-1} className="leading-relaxed font-semibold">
          이 브라우저가 저장을 막고 있어 기록을 남기거나 볼 수 없습니다.
        </p>
      </div>
    );
  }

  const some = record.sessions.length > 0 || record.unlisted.length > 0;
  const noted = record.sessions.filter(({ subjects }) => subjects.some(({ last }) => last !== undefined));
  const graded = noted.length > 0 || record.unlisted.some(({ attempts }) => attempts.some(({ correct }) => correct !== null));

  // 다른 탭에서 그 과목의 새 풀이를 채점했거나 그 문항을 되돌렸으면 앞의 글과 "되돌리기"는 맞지 않다.
  const about = lastNotice?.about;
  const current =
    about === undefined ||
    record.sessions.some(
      ({ session, subjects }) =>
        session === about.session &&
        subjects.some(({ last, removed }) => last?.at === about.at && (about.number === undefined || removed.includes(about.number))),
    );
  const notice = current ? lastNotice : null;
  const undoable = notice?.about?.number === undefined ? null : { ...notice.about, number: notice.about.number };

  function remove({ session, subjects }: SessionRecord, number: number): void {
    const at = subjects.find(({ missed }) => missed?.includes(number))?.last?.at;
    if (at === undefined) return;
    const saved = store.editNote(session, at, (removed) => [...removed, number]);
    setNotice(
      saved
        ? { text: `${number}번을 노트에서 뺐습니다.`, about: { session, at, number } }
        : { text: `이 브라우저에 저장하지 못해 ${number}번을 빼지 못했습니다.`, about: { session, at } },
    );
  }

  function undo({ session, at, number }: { session: RecordSession; at: number; number: number }): void {
    flushSync(() => {
      const saved = store.editNote(session, at, (removed) => removed.filter((other) => other !== number));
      setNotice(
        saved ? null : { text: `이 브라우저에 저장하지 못해 ${number}번을 되돌리지 못했습니다.`, about: { session, at, number } },
      );
    });
    root.current?.querySelector<HTMLElement>(`[data-remove="${session.title} ${number}번"]`)?.focus();
  }

  /** 과목마다 기준이 되는 풀이가 다를 수 있어 풀이마다 비운다. 하나라도 적지 못하면 그 풀이의 것이 남아 다시 누를 수 있다. */
  function restore({ session, subjects }: SessionRecord): void {
    const times = new Set(subjects.flatMap(({ last, removed }) => (last === undefined || removed.length === 0 ? [] : [last.at])));
    const at = Array.from(times).find((time) => !store.editNote(session, time, () => []));
    setNotice(at === undefined ? null : { text: "이 브라우저에 저장하지 못해 뺀 문항을 다시 넣지 못했습니다.", about: { session, at } });
  }

  function clear(): void {
    let cleared = false;
    flushSync(() => {
      cleared = store.clear();
      setNotice(cleared ? null : { text: "이 브라우저에서 기록을 모두 지우지 못했습니다." });
    });
    // 지우지 못했으면 확인 창이 닫히며 초점이 "기록 모두 지우기"로 돌아간다.
    if (cleared) root.current?.querySelector<HTMLElement>("h2")?.focus();
  }

  // 뺀 자리에서 멀리 가지 않고 되돌리게 화면 아래에 붙인다. 낭독기에는 아래의 `role="status"`가 알린다.
  const bar =
    notice === null ? null : (
      <div
        data-bottom-bar="fixed"
        className="fixed inset-x-0 bottom-0 z-10 mx-auto flex max-w-page flex-wrap items-center gap-x-3 border-t border-neutral-300 bg-white px-5 py-2 text-base dark:border-neutral-700 dark:bg-neutral-950"
      >
        <p aria-hidden="true" className="grow font-semibold">
          {notice.text}
        </p>
        {undoable === null ? null : (
          <button type="button" onClick={() => undo(undoable)} className={`${BUTTON} min-w-28`}>
            되돌리기
          </button>
        )}
      </div>
    );

  return (
    <div ref={root} {...keepFocus} className="flex flex-col gap-8">
      {graded ? (
        <Rates groups={groups} rates={subjectRates(groups.length, record.sessions)} />
      ) : (
        <section aria-labelledby="empty-heading" className="flex flex-col gap-3">
          <h2 id="empty-heading" tabIndex={-1} className={HEADING}>
            {some ? "아직 채점된 기록이 없습니다" : "아직 기록이 없습니다"}
          </h2>
          <p className="leading-relaxed">문제를 풀고 제출해 채점하면 여기에 쌓입니다.</p>
          <Link href={free.path} prefetch={false} className={LINK}>
            {`${free.title} 풀러 가기`}
          </Link>
        </section>
      )}
      {noted.length === 0 ? null : (
        <section aria-labelledby="note-heading" className="flex flex-col gap-4">
          <h2 id="note-heading" className={HEADING}>
            오답노트
          </h2>
          <p className="text-sm leading-relaxed">
            과목마다, 그 과목을 풀고 채점한 마지막 풀이에서 틀렸거나 답하지 않은 문항입니다. 뺀 문항도 다음 풀이에서 또 틀리면 다시 나옵니다.
          </p>
          {noted.map((own) => (
            <NoteSession
              key={own.session.title}
              session={own.session}
              subjects={own.subjects}
              undo={undoable?.session === own.session ? { number: undoable.number, bar } : null}
              onRemove={(number) => remove(own, number)}
              onRestore={() => restore(own)}
            />
          ))}
        </section>
      )}
      {some ? <History record={record} passing={passing} /> : null}
      {some ? (
        <div className="flex">
          <ConfirmButton
            label="기록 모두 지우기"
            title="기록을 모두 지울까요?"
            text={`${examName}의 지난 풀이, 오답노트에서 뺀 표시, 제출한 결과를 모두 지웁니다. 지운 것은 되돌릴 수 없습니다. 푸는 중인 답은 지우지 않고 남깁니다.`}
            confirmLabel="모두 지우기"
            onConfirm={clear}
          />
        </div>
      ) : null}
      {/* 글의 칸은 늘 있어야 낭독기가 바뀐 것을 읽는다. */}
      <p role="status" className="sr-only">
        {notice?.text}
      </p>
      {undoable === null ? bar : null}
    </div>
  );
}

function Rates({ groups, rates }: { groups: readonly { stage: number; name: string }[]; rates: readonly SubjectRate[] }) {
  return (
    <section aria-labelledby="rate-heading" className="flex flex-col gap-3">
      <h2 id="rate-heading" tabIndex={-1} className={HEADING}>
        과목별 정답률
      </h2>
      <p className="text-sm leading-relaxed">과목마다, 그 과목을 풀고 채점한 마지막 풀이로 셈합니다.</p>
      <ul className="flex flex-col gap-3">
        {groups.map(({ stage, name }, i) => {
          const { correct, count, tried, lowest } = rates[i];
          return (
            <li key={i} className="flex flex-col gap-1 rounded-xl border border-neutral-300 p-3 tabular-nums dark:border-neutral-700">
              <p className="text-sm text-neutral-600 dark:text-neutral-400">{`${stage}차`}</p>
              <h3 className="leading-snug font-semibold">{name}</h3>
              {count === 0 ? (
                <p>{tried ? "아직 채점하지 못했습니다." : "아직 풀지 않았습니다."}</p>
              ) : (
                <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="text-xl font-bold">{`정답률 ${numberLabel((correct / count) * 100)}%`}</span>{" "}
                  <span className="text-sm">{`맞은 문항 ${correct}/${count}`}</span>
                </p>
              )}
              {lowest ? <p className="font-semibold">채점된 과목 가운데 정답률이 가장 낮습니다.</p> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** 교시마다 모든 풀이. 새것부터다. */
function History({ record, passing }: { record: ExamRecord; passing: Passing }) {
  return (
    <section aria-labelledby="past-heading" className="flex flex-col gap-4 tabular-nums">
      <h2 id="past-heading" className={HEADING}>
        지난 풀이
      </h2>
      {record.sessions.map(({ session, attempts }) => (
        <section key={session.title} aria-label={`${session.title} 지난 풀이`} className="flex flex-col gap-2">
          <h3 className="font-semibold">{session.title}</h3>
          <ol className="flex flex-col gap-2">
            {attempts.map((attempt) => (
              <AttemptItem key={attempt.at} attempt={attempt} subjects={session.subjects} passing={passing} />
            ))}
          </ol>
        </section>
      ))}
      {record.unlisted.map(({ year, stage, period, attempts }) => {
        const title = `${year}년 ${stage}차 ${period}교시`;
        return (
          <section key={title} aria-label={`${title} 지난 풀이`} className="flex flex-col gap-2">
            <h3 className="font-semibold">{title}</h3>
            <p className="text-sm leading-relaxed">지금 목록에 없는 회차라 맞은 문항의 수만 보이고, 정답률에는 넣지 않습니다.</p>
            <ol className="flex flex-col gap-2">
              {attempts.map(({ at, correct, voidUnanswered }) => (
                <li key={at} className="flex flex-col gap-1 rounded-xl border border-neutral-300 p-3 leading-snug dark:border-neutral-700">
                  <p className="font-semibold">{dateLabel(at)}</p>
                  <p>{correct === null ? "채점하지 못함" : `맞은 문항 ${correct}개`}</p>
                  <VoidUnanswered count={voidUnanswered} />
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </section>
  );
}
