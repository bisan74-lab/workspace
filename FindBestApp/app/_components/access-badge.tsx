import { accessLabel, type PublicRound } from "@/lib/exams";

const FREE =
  "bg-emerald-700 text-white dark:bg-emerald-400 dark:text-neutral-950";
const LOCKED =
  "border border-neutral-500 bg-transparent text-neutral-700 dark:border-neutral-400 dark:text-neutral-200";

/**
 * 무료 회차와 잠긴 회차를 가르는 표시. 색만이 아니라 글자(`무료` / `이용권`)와 테두리 모양이 다르다.
 * 어느 쪽인지는 읽기 계층이 회차의 값(`free`)으로 낸 것을 그대로 쓴다.
 */
export function AccessBadge({ round }: { round: Pick<PublicRound, "free"> }) {
  return (
    <span
      className={`inline-flex min-h-7 shrink-0 items-center rounded-full px-3 text-sm font-semibold ${round.free ? FREE : LOCKED}`}
    >
      {accessLabel(round)}
    </span>
  );
}
