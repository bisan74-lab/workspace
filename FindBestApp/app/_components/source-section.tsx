import { sourceNotice, type SourceNoticeRound } from "@/lib/attribution";
import { NoticeText } from "./notice-text";

/** 회차 쪽과 교시 쪽 아래의 출처 표시. 글은 lib/attribution.ts에 있다. */
export function SourceSection({ round }: { round: SourceNoticeRound }) {
  return (
    <section
      aria-labelledby="source-heading"
      className="flex flex-col gap-2 rounded-xl bg-neutral-100 p-4 text-sm leading-relaxed text-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
    >
      <h2 id="source-heading" className="font-semibold">
        출처
      </h2>
      {sourceNotice(round).map((sentence, index) => (
        <p key={index}>
          <NoticeText sentence={sentence} />
        </p>
      ))}
    </section>
  );
}
