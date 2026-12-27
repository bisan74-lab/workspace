"use client";

import { type ChangeEvent, type FocusEvent, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { type AnswerKey, solvedNumbersWith } from "@/lib/cbt/grade";
import { createLogStore, type Recorded } from "@/lib/cbt/log";
import { clockLabel } from "@/lib/cbt/run";
import { createProgressStore } from "@/lib/cbt/store";
import type { Subject } from "@/lib/content";
import { type Report, ReportSection } from "../report-section";
import { AnswerSheet } from "./answer-sheet";
import { useBackLayer } from "./back-layer";
import { BUTTON } from "./button";
import { Clock } from "./clock";
import { ResetButton } from "./dialog";
import { PastAttempts } from "./history";
import { LeaveView } from "./leave";
import { allCorrectText, ResultView, type Stage } from "./result";
import { gradeText, useGradeMarks } from "./review";
import { pickRow } from "./pick-row";
import { SubmitButton } from "./submit";

// 푸는 화면에서 브라우저가 맡는 일(W-2b-1, W-2b-2, W-3): 고른 답 듣기, 한 문항씩 보이기, 답안 표, 저장, 시계, 제출, 채점, 다시 보기,
// 뒤로 가기(W-2c). 화면은 여섯이다: 시작, 문항, 나갈지 묻기, 멈춤, 결과, 채점한 문항. 문항은 늘 HTML에 있고 다른 화면에서는 숨긴다.
// 문항은 서버에서 그려진 것을 받는다. 문항의 글과 수식 변환기는 여기로 가져오지 않는다.

/** 라디오의 `name`(`q-<번호>`)에서 문항 번호를 꺼낸다. */
function questionOf(radio: HTMLInputElement): number {
  return Number(radio.name.slice(2));
}

function radios(form: HTMLFormElement | null, selector = "input[type=radio]"): HTMLInputElement[] {
  return Array.from(form?.querySelectorAll<HTMLInputElement>(selector) ?? []);
}

/** 문항 대신 보이는 화면(시작, 나갈지 묻기, 멈춤, 결과) 하나. 바뀔 때 초점이 제목으로 간다. */
function Panel({ title, hidden, children }: { title: string; hidden?: boolean; children: ReactNode }) {
  return (
    <section data-panel="" hidden={hidden} aria-labelledby="panel-heading" className="flex flex-col gap-4">
      <h2 id="panel-heading" tabIndex={-1} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** 채점한 풀이를 다시 보는 상태. 저장하지 않는다: 새로 고치면 결과 화면부터 연다. */
interface Review {
  /** 어느 풀이의 것인가(제출한 때). 다른 탭에서 지우고 새로 푼 풀이에 앞 풀이의 정답이 붙지 않게 한다. */
  at: number;
  key: AnswerKey;
  /** 보고 있는 문항. 결과 화면이면 null이다. */
  number: number | null;
  wrongOnly: boolean;
}

export function Player({
  storageKey,
  logKey,
  minutes,
  subjects,
  intro,
  items,
  answersPath,
  refused,
  report,
  stage,
  notes,
  children,
}: {
  storageKey: string;
  /** 지난 풀이의 열쇠. */
  logKey: string;
  /** 시험 시간(분). */
  minutes: number;
  subjects: readonly Subject[];
  /** 시작 화면에 놓는 시험 시간·문항 수·과목. */
  intro: ReactNode;
  /** 서버에서 그린 문항. 번호 순이고 1번부터다. */
  items: readonly ReactNode[];
  /** 정답 파일의 주소. 제출한 뒤에만 받는다. */
  answersPath: string;
  /** 정답 파일이 404일 때의 글. 이용권으로 연 회차에만 있다. */
  refused?: string;
  /** 채점한 문항에 놓는 오류 신고 링크. 받는 주소가 없는 빌드에는 없다. */
  report?: Report;
  /** 합격 기준을 함께 보는 차수와 그 회차의 교시들. */
  stage: Stage;
  /** 결과 화면에 놓는 글(공단의 채점이 아니라는 말, 정답의 출처). */
  notes: ReactNode;
  /** 문항과 아래 단추 줄 사이에 놓는 것(출처 표시). */
  children: ReactNode;
}) {
  const limit = minutes * 60_000;
  const [store] = useState(() => createProgressStore(storageKey, items.length, limit));
  const { ready, saved, answers, current, run } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );
  const [log] = useState(() => createLogStore(logKey, subjects, limit));
  const attempts = useSyncExternalStore(log.subscribe, log.getSnapshot, log.getServerSnapshot);
  const own = run?.state === "submitted" ? attempts.find(({ at }) => at === run.at) : undefined;
  const result = run?.state === "submitted" ? run.result : undefined;
  // 풀이는 적었는데 채점한 것을 적지 못했으면(자리가 모자람) 점수는 다음에 채운다. 다른 점수가 적혀 있으면 이번 결과는 남지 않는다.
  const recorded: Recorded =
    own === undefined
      ? "none"
      : result === undefined || String(own.result?.correct) === String(result.correct)
        ? "graded"
        : own.result === undefined
          ? "ungraded"
          : "none";
  const root = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [clockShown, setClockShown] = useState(true);
  const [lastReview, setReview] = useState<Review | null>(null);
  const review = run?.state === "submitted" && lastReview?.at === run.at ? lastReview : null;
  const answered = Object.keys(answers).length;
  const live = ready && run !== null && run.state !== "paused" && run.state !== "submitted";
  const [leaving, setLeaving] = useState(false);
  // 묻는 동안 다른 탭에서 제출하거나 지웠으면 물을 것이 없다. 그 뒤에 새로 시작한 풀이에서 묻지 않게 한다.
  if (leaving && !live) setLeaving(false);
  // 저장을 읽기 전(서버에서 그린 HTML)에는 1번 문항이 보인다. 자바스크립트가 없어도 문항이 있어야 한다.
  const solving = !ready || (live && !leaving);
  const answerKey = review === null || review.number === null ? null : review.key;
  const shown = review?.number ?? current;
  const mistakes = answerKey === null ? [] : solvedNumbersWith(subjects, answerKey, answers, ["wrong", "unanswered"]);
  // 이전·다음이 멈추는 문항들.
  const stops = answerKey !== null && review?.wrongOnly ? mistakes : items.map((_, index) => index + 1);
  const previous = stops.filter((number) => number < shown).at(-1);
  const next = stops.find((number) => number > shown);

  // 자바스크립트가 붙기 전에 고른 답은 화면에 남아 있지만 이벤트가 오지 않는다. 붙을 때 한 번 읽는다.
  // 아래의 칠하기보다 먼저여야 한다.
  useEffect(() => {
    const picked = radios(form.current, "input:checked").map((radio) => [questionOf(radio), Number(radio.value)]);
    store.adopt(Object.fromEntries(picked));
  }, [store]);

  // 라디오를 저장된 답에 맞춘다. `form.reset()`은 쓰지 않는다: 바로 뒤에 같은 보기를 눌러도 React에 이벤트가 오지 않는다.
  useEffect(() => {
    if (!ready) return;
    for (const radio of radios(form.current)) {
      const checked = answers[questionOf(radio)] === Number(radio.value);
      if (radio.checked !== checked) radio.checked = checked;
    }
  }, [ready, answers]);

  useGradeMarks(form, answerKey, answers);

  /** 바뀐 문항이나 화면이 보이게 된 뒤에 초점을 제목으로 보낸다. 문항은 그 위에서, 다른 화면은 쪽의 맨 위에서 시작한다. */
  function show(change: () => void): void {
    flushSync(change);
    const target = root.current?.querySelector("[data-panel]:not([hidden]), form:not([hidden]) > [data-item]:not([hidden])");
    target?.querySelector("h2")?.focus({ preventScroll: true });
    (target?.matches("[data-panel]") ? target.closest("main") : target)?.scrollIntoView();
  }

  // 푸는 중에 뒤로 가면 나갈지 묻고, 채점한 문항에서 뒤로 가면 결과로 간다. 열린 창은 그 화면과 함께 사라진다.
  useBackLayer(ready, (live && !leaving) || answerKey !== null, (onLayer) => {
    if (live) show(() => setLeaving(!onLayer));
    else if (!onLayer && review !== null && review.number !== null) show(() => setReview({ ...review, number: null }));
  });

  function go(number: number | undefined): void {
    if (number === undefined) return;
    show(() => (review === null ? store.move(number) : setReview({ ...review, number })));
  }

  function onChange(event: ChangeEvent<HTMLFormElement>): void {
    const radio: unknown = event.target;
    if (radio instanceof HTMLInputElement) store.choose(questionOf(radio), Number(radio.value));
  }

  /**
   * 글쇠로 간 보기는 줄 전체가 보이게 민다. 브라우저는 라디오만 보이게 밀어 긴 보기의 아래쪽이 단추 줄에 가린다.
   * 마우스와 손가락으로 누른 때는 밀지 않는다: 옆으로 민 표가 첫 칸으로 되돌아간다.
   */
  function onFocus(event: FocusEvent<HTMLFormElement>): void {
    const target: unknown = event.target;
    if (!(target instanceof HTMLInputElement) || !target.matches(":focus-visible")) return;
    (target.closest("th") ?? target.closest("label"))?.scrollIntoView({ block: "nearest" });
  }

  return (
    <div ref={root} className="flex grow flex-col gap-4">
      <p role="status" className="text-sm font-semibold empty:hidden">
        {saved
          ? ""
          : recorded !== "none"
            ? `이 브라우저에 답을 저장하지 못했습니다. 이번 ${recorded === "graded" ? "결과는" : "풀이는"} 지난 풀이에 남아 있습니다.`
            : "이 브라우저에는 답이 저장되지 않습니다. 이 화면을 닫으면 고른 답이 사라집니다."}
      </p>
      {ready && run === null ? (
        <Panel title="시작하기 전에">
          {intro}
          {answered === 0 ? null : (
            <p className="font-semibold">{`이미 고른 답 ${answered}개가 있습니다. 시작하면 그대로 이어집니다.`}</p>
          )}
          <button type="button" onClick={() => show(() => store.start(true))} className={BUTTON}>
            시간 재고 풀기
          </button>
          <button type="button" onClick={() => show(() => store.start(false))} className={BUTTON}>
            시간 없이 풀기
          </button>
          <div className="pb-4 empty:hidden">
            <PastAttempts attempts={attempts} subjects={subjects} passing={stage.passing} />
          </div>
        </Panel>
      ) : null}
      {live && leaving ? (
        <Panel title="나갈까요?">
          <LeaveView
            run={run}
            limit={limit}
            saved={saved}
            // 정답 파일은 `/<종목>/<연도>/<차수>-<교시>/answers.json`이다.
            roundPath={answersPath.split("/", 3).join("/")}
            onContinue={() => show(() => setLeaving(false))}
            onPause={store.pause}
          />
        </Panel>
      ) : null}
      {run?.state === "paused" ? (
        <Panel title="멈췄습니다">
          <p className="tabular-nums">{`남은 시간 ${clockLabel(run.left)}`}</p>
          {saved ? <p className="leading-relaxed">화면을 닫아도 남은 시간과 고른 답이 그대로입니다.</p> : null}
          <button type="button" onClick={() => show(store.resume)} className={BUTTON}>
            계속
          </button>
        </Panel>
      ) : null}
      {run?.state === "submitted" ? (
        <Panel title="채점 결과" hidden={answerKey !== null}>
          <ResultView
            key={run.at}
            run={run}
            answers={answers}
            total={items.length}
            store={store}
            log={log}
            past={attempts.filter(({ at }) => at !== run.at)}
            recorded={recorded}
            answersPath={answersPath}
            refused={refused}
            storageKey={storageKey}
            subjects={subjects}
            stage={stage}
            notes={notes}
            saved={saved}
            show={show}
            onReview={(key, number, all) =>
              show(() => setReview({ at: run.at, key, number, wrongOnly: !all && (review?.wrongOnly ?? false) }))
            }
          />
          <div className="flex pb-4">
            <ResetButton
              label="다시 풀기"
              title="다시 풀까요?"
              erased="채점 결과, 고른 답, 시간"
              recorded={recorded}
              onReset={() => show(store.reset)}
            />
          </div>
        </Panel>
      ) : null}
      {/* autoComplete="off": 뒤로 왔을 때 브라우저가 라디오를 되살려, 지운 답을 새로 고른 답으로 잘못 읽는 일을 막는다. */}
      <form
        ref={form}
        hidden={!solving && answerKey === null}
        autoComplete="off"
        onChange={onChange}
        onFocus={onFocus}
        onClick={pickRow}
        onSubmit={(event) => event.preventDefault()}
        className={solving || answerKey !== null ? "flex flex-col gap-4" : undefined}
      >
        {/* 라디오에서 Enter를 눌러도 폼이 보내지지 않게 한다. 자바스크립트가 붙기 전에도 듣는다. */}
        <button type="submit" disabled hidden />
        {items.map((item, index) => (
          <div key={index} data-item="" hidden={index + 1 !== shown} className="scroll-mt-4">
            {item}
          </div>
        ))}
        {answerKey === null ? (
          <button
            type="button"
            disabled={!ready}
            onClick={() => store.clear(current)}
            className={`${BUTTON} min-w-28 self-end`}
          >
            답 지우기
          </button>
        ) : (
          <p data-grade="" className="rounded-lg border border-neutral-500 p-3 leading-relaxed font-semibold">
            {gradeText(answerKey[shown - 1], answers[shown])}
          </p>
        )}
      </form>
      {solving || answerKey !== null ? (
        <>
          <div className="flex flex-wrap gap-2">
            {run?.state === "running" ? (
              <>
                <button type="button" onClick={() => setClockShown(!clockShown)} className={`${BUTTON} flex-1`}>
                  {clockShown ? "시계 숨기기" : "시계 보이기"}
                </button>
                <button type="button" onClick={() => show(store.pause)} className={`${BUTTON} flex-1`}>
                  멈추기
                </button>
              </>
            ) : null}
            {review === null ? (
              <SubmitButton
                subjects={subjects}
                answers={answers}
                total={items.length}
                disabled={!ready}
                onPick={go}
                onSubmit={() => show(store.submit)}
              />
            ) : (
              <>
                {mistakes.length === 0 ? (
                  <p className="flex min-h-12 flex-1 items-center font-semibold">{allCorrectText(subjects, answers)}</p>
                ) : (
                  <button
                    type="button"
                    aria-pressed={review.wrongOnly}
                    onClick={() => setReview({ ...review, wrongOnly: !review.wrongOnly })}
                    className={`${BUTTON} flex-1 aria-pressed:ring-2 aria-pressed:ring-neutral-900 dark:aria-pressed:ring-neutral-100`}
                  >
                    틀린 문항만{review.wrongOnly ? <span aria-hidden="true">&nbsp;✓</span> : null}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => show(() => setReview({ ...review, number: null }))}
                  className={`${BUTTON} flex-1`}
                >
                  결과로 돌아가기
                </button>
              </>
            )}
          </div>
          {/* 칸을 따로 두지 않는다: 칸이 늘면 받는 주소가 없는 빌드의 HTML에서도 `useId`의 이름이 바뀐다. */}
          {answerKey === null || report === undefined ? (
            children
          ) : (
            <>
              <ReportSection report={report} number={shown} />
              {children}
            </>
          )}
          <div
            data-bottom-bar=""
            className="sticky bottom-0 -mx-3 mt-auto flex flex-col gap-1 border-t border-neutral-300 bg-white px-[12px] py-2 dark:border-neutral-700 dark:bg-neutral-950"
          >
            {run === null || review !== null ? null : (
              <Clock
                run={run}
                limit={limit}
                shown={clockShown}
                subjects={subjects}
                answers={answers}
                total={items.length}
                onSubmit={() => show(store.submit)}
                onContinue={store.continueUntimed}
              />
            )}
            {/* 여백은 px로 둔다: 글자를 200%로 키워도 늘지 않아 가로 320에서 셋이 한 줄에 들어간다. 그래도 넘치면 잘리지 않고 다음 줄로 간다. */}
            <nav aria-label="문항 이동" className="flex flex-wrap gap-[8px]">
              <button
                type="button"
                disabled={!ready || previous === undefined}
                onClick={() => go(previous)}
                className={`${BUTTON} flex-1`}
              >
                이전
              </button>
              <AnswerSheet
                subjects={subjects}
                answers={answers}
                current={shown}
                answerKey={answerKey}
                disabled={!ready}
                onPick={go}
                onReset={() => show(store.reset)}
              />
              <button
                type="button"
                disabled={!ready || next === undefined}
                onClick={() => go(next)}
                className={`${BUTTON} flex-1`}
              >
                다음
              </button>
            </nav>
          </div>
        </>
      ) : null}
    </div>
  );
}
