"use client";

import { type ChangeEvent, type MouseEvent, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { createProgressStore } from "@/lib/cbt/store";
import type { Subject } from "@/lib/content";
import { AnswerSheet } from "./answer-sheet";
import { BUTTON } from "./button";

// 푸는 화면에서 브라우저가 맡는 일(W-2b-1): 고른 답 듣기, 한 문항씩 보이기, 답안 표, 저장.
// 문항은 서버에서 그려진 것을 받는다. 문항의 글과 수식 변환기는 여기로 가져오지 않는다.

/** 라디오의 `name`(`q-<번호>`)에서 문항 번호를 꺼낸다. */
function questionOf(radio: HTMLInputElement): number {
  return Number(radio.name.slice(2));
}

function radios(form: HTMLFormElement | null, selector = "input[type=radio]"): HTMLInputElement[] {
  return Array.from(form?.querySelectorAll<HTMLInputElement>(selector) ?? []);
}

export function Player({
  storageKey,
  subjects,
  items,
  children,
}: {
  storageKey: string;
  subjects: readonly Subject[];
  /** 서버에서 그린 문항. 번호 순이고 1번부터다. */
  items: readonly ReactNode[];
  /** 문항과 아래 단추 줄 사이에 놓는 것(출처 표시). */
  children: ReactNode;
}) {
  const [store] = useState(() => createProgressStore(storageKey, items.length));
  const { ready, saved, answers, current } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );
  const form = useRef<HTMLFormElement>(null);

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

  /** 바뀐 문항이 보이게 된 뒤에 초점을 제목으로 보내고, 화면을 그 문항의 위에서 시작한다. */
  function show(change: () => void): void {
    flushSync(change);
    const item = form.current?.querySelector("[data-item]:not([hidden])");
    item?.querySelector("h2")?.focus({ preventScroll: true });
    item?.scrollIntoView();
  }

  function onChange(event: ChangeEvent<HTMLFormElement>): void {
    const radio: unknown = event.target;
    if (radio instanceof HTMLInputElement) store.choose(questionOf(radio), Number(radio.value));
  }

  /** 표로 된 보기는 첫 칸에만 라벨이 있다. 줄의 다른 곳을 누르면 그 줄의 라디오를 대신 누른다. */
  function onClick(event: MouseEvent<HTMLFormElement>): void {
    if (!(event.target instanceof Element) || event.target.closest("label") !== null) return;
    const radio = event.target.closest("[data-choice-row]")?.querySelector("input");
    radio?.focus({ preventScroll: true });
    radio?.click();
  }

  return (
    <>
      <p role="status" className="text-sm font-semibold empty:hidden">
        {saved ? "" : "이 브라우저에는 답이 저장되지 않습니다. 이 화면을 닫으면 고른 답이 사라집니다."}
      </p>
      {/* autoComplete="off": 뒤로 왔을 때 브라우저가 라디오를 되살려, 지운 답을 새로 고른 답으로 잘못 읽는 일을 막는다. */}
      <form
        ref={form}
        autoComplete="off"
        onChange={onChange}
        onClick={onClick}
        onSubmit={(event) => event.preventDefault()}
        className="flex flex-col gap-4"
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
          className={`${BUTTON} self-end`}
        >
          답 지우기
        </button>
      </form>
      {children}
      <nav
        aria-label="문항 이동"
        data-bottom-bar=""
        className="sticky bottom-0 -mx-3 mt-auto flex gap-2 border-t border-neutral-300 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-950"
      >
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
    </>
  );
}
