"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { ongoingText } from "@/lib/cbt/ongoing";
import { readItem, watchStorage } from "@/lib/cbt/watch";

interface OngoingSession {
  /** `2026년 제37회 공인중개사 1차 1교시`. */
  title: string;
  /** 푸는 화면의 주소. */
  path: string;
  storageKey: string;
  minutes: number;
  questionCount: number;
}

/**
 * 이 브라우저에서 풀던 교시마다 링크 하나. 상태는 읽은 때의 것이고 초마다 바꾸지 않는다.
 * 서버에서 그린 HTML과 첫 그리기에는 아무것도 없고, 풀던 것이 없으면 그대로 아무것도 없다.
 */
export function OngoingList({ sessions }: { sessions: readonly OngoingSession[] }) {
  // 한 문자열로 낸다. 부를 때마다 새 배열이면 React가 끝없이 다시 그린다.
  const texts: (string | null)[] = JSON.parse(
    useSyncExternalStore(
      watchStorage,
      () =>
        JSON.stringify(
          sessions.map(({ storageKey, questionCount, minutes }) =>
            ongoingText(readItem(storageKey), questionCount, minutes * 60_000, Date.now()),
          ),
        ),
      () => "[]",
    ),
  );
  if (!texts.some(Boolean)) return null;

  return (
    <section aria-labelledby="ongoing-heading" className="flex flex-col gap-3">
      <h2 id="ongoing-heading" className="text-sm font-semibold text-neutral-600 dark:text-neutral-400">
        이어 풀기
      </h2>
      <ul className="flex flex-col gap-3">
        {sessions.map(({ title, path }, i) =>
          texts[i] ? (
            <li key={path}>
              <Link
                href={path}
                prefetch={false}
                className="flex min-h-16 flex-col justify-center gap-0.5 rounded-xl border border-neutral-300 px-4 py-3 active:bg-neutral-100 dark:border-neutral-700 dark:active:bg-neutral-900"
              >
                <span className="text-lg leading-snug font-semibold">{title}</span>{" "}
                <span className="text-sm text-neutral-600 dark:text-neutral-400">{texts[i]}</span>
              </Link>
            </li>
          ) : null,
        )}
      </ul>
    </section>
  );
}
