"use client";

import { type ChangeEvent, type FocusEvent, type MouseEvent, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { clockLabel } from "@/lib/cbt/run";
import { createProgressStore } from "@/lib/cbt/store";
import type { Subject } from "@/lib/content";
import { AnswerSheet } from "./answer-sheet";
import { BUTTON } from "./button";
import { Clock } from "./clock";
import { ResetButton } from "./dialog";
import { ResultView, type Stage } from "./result";
import { SubmitButton } from "./submit";

// 푸는 화면에서 브라우저가 맡는 일(W-2b-1, W-2b-2, W-3a): 고른 답 듣기, 한 문항씩 보이기, 답안 표, 저장, 시계, 제출, 채점.
// 화면은 넷이다: 시작, 문항, 멈춤, 결과. 문항은 늘 HTML에 있고 다른 화면에서는 숨긴다.
// 문항은 서버에서 그려진 것을 받는다. 문항의 글과 수식 변환기는 여기로 가져오지 않는다.

/** 라디오의 `name`(`q-<번호>`)에서 문항 번호를 꺼낸다. */
function questionOf(radio: HTMLInputElement): number {
  return Number(radio.name.slice(2));
}

function radios(form: HTMLFormElement | null, selector = "input[type=radio]"): HTMLInputElement[] {
  return Array.from(form?.querySelectorAll<HTMLInputElement>(selector) ?? []);
}

/** 문항 대신 보이는 화면(시작, 멈춤, 결과) 하나. 바뀔 때 초점이 제목으로 간다. */
function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section data-panel="" aria-labelledby="panel-heading" className="flex flex-col gap-4">
      <h2 id="panel-heading" tabIndex={-1} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function Player({
  storageKey,
  minutes,
  subjects,
  intro,
  items,
  answersPath,
  stage,
  notes,
  children,
}: {
  storageKey: string;
  /** 시험 시간(분). */
  minutes: number;
  subjects: readonly Subject[];
  /** 시작 화면에 놓는 시험 시간·문항 수·과목. */
  intro: ReactNode;
  /** 서버에서 그린 문항. 번호 순이고 1번부터다. */
  items: readonly ReactNode[];
  /** 정답 파일의 주소. 제출한 뒤에만 받는다. */
  answersPath: string;
  /** 합격 기준을 함께 보는 차수. */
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
  const root = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [clockShown, setClockShown] = useState(true);
  const answered = Object.keys(answers).length;
  // 저장을 읽기 전(서버에서 그린 HTML)에는 1번 문항이 보인다. 자바스크립트가 없어도 문항이 있어야 한다.
  const solving = !ready || (run !== null && run.state !== "paused" && run.state !== "submitted");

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

  /** 바뀐 문항이나 화면이 보이게 된 뒤에 초점을 제목으로 보낸다. 문항은 그 위에서, 다른 화면은 쪽의 맨 위에서 시작한다. */
  function show(change: () => void): void {
    flushSync(change);
    const target = root.current?.querySelector("[data-panel], form:not([hidden]) > [data-item]:not([hidden])");
    target?.querySelector("h2")?.focus({ preventScroll: true });
    (target?.matches("[data-panel]") ? target.closest("main") : target)?.scrollIntoView();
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

  /** 표로 된 보기는 첫 칸에만 라벨이 있다. 줄의 다른 곳을 누르면 그 줄의 라디오를 대신 누른다. */
  function onClick(event: MouseEvent<HTMLFormElement>): void {
    if (!(event.target instanceof Element) || event.target.closest("label") !== null) return;
    const radio = event.target.closest("[data-choice-row]")?.querySelector("input");
    radio?.focus({ preventScroll: true });
    radio?.click();
  }

  return (
    <div ref={root} className="flex grow flex-col gap-4">
      <p role="status" className="text-sm font-semibold empty:hidden">
        {saved ? "" : "이 브라우저에는 답이 저장되지 않습니다. 이 화면을 닫으면 고른 답이 사라집니다."}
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
        <Panel title="채점 결과">
          <ResultView
            key={run.at}
            run={run}
            answers={answers}
            total={items.length}
            store={store}
            answersPath={answersPath}
            storageKey={storageKey}
            subjects={subjects}
            stage={stage}
            notes={notes}
            show={show}
          />
          <div className="flex pb-4">
            <ResetButton
              label="다시 풀기"
              title="다시 풀까요?"
              erased="채점 결과, 고른 답, 시간"
              onReset={() => show(store.reset)}
            />
          </div>
        </Panel>
      ) : null}
      {/* autoComplete="off": 뒤로 왔을 때 브라우저가 라디오를 되살려, 지운 답을 새로 고른 답으로 잘못 읽는 일을 막는다. */}
      <form
        ref={form}
        hidden={!solving}
        autoComplete="off"
        onChange={onChange}
        onFocus={onFocus}
        onClick={onClick}
        onSubmit={(event) => event.preventDefault()}
        className={solving ? "flex flex-col gap-4" : undefined}
      >
        {/* 라디오에서 Enter를 눌러도 폼이 보내지지 않게 한다. 자바스크립트가 붙기 전에도 듣는다. */}
        <button type="submit" disabled hidden />
        {items.map((item, index) => (
          <div key={index} data-item="" hidden={index + 1 !== current} className="scroll-mt-4">
            {item}
          </div>
        ))}
        <button
          type="button"
          disabled={!ready}
          onClick={() => store.clear(current)}
          className={`${BUTTON} min-w-28 self-end`}
        >
          답 지우기
        </button>
      </form>
      {solving ? (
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
            <SubmitButton
              answers={answers}
              total={items.length}
              disabled={!ready}
              onPick={(number) => show(() => store.move(number))}
              onSubmit={() => show(store.submit)}
            />
          </div>
          {children}
          <div
            data-bottom-bar=""
            className="sticky bottom-0 -mx-3 mt-auto flex flex-col gap-1 border-t border-neutral-300 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-950"
          >
            {run === null ? null : (
              <Clock
                run={run}
                limit={limit}
                shown={clockShown}
                answered={answered}
                total={items.length}
                onSubmit={() => show(store.submit)}
                onContinue={store.continueUntimed}
              />
            )}
            <nav aria-label="문항 이동" className="flex gap-2">
              <button
                type="button"
                disabled={!ready || current === 1}
                onClick={() => show(() => store.move(current - 1))}
                className={`${BUTTON} flex-1`}
              >
                이전
              </button>
              <AnswerSheet
                subjects={subjects}
                answers={answers}
                current={current}
                disabled={!ready}
                onPick={(number) => show(() => store.move(number))}
                onReset={() => show(store.reset)}
              />
              <button
                type="button"
                disabled={!ready || current === items.length}
                onClick={() => show(() => store.move(current + 1))}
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
