import { type Access, accessLabel, accessOf, type PublicRound } from "@/lib/exams";

const STYLES: Record<Access, string> = {
  free: "bg-emerald-700 text-white dark:bg-emerald-400 dark:text-neutral-950",
  pass: "border border-neutral-500 bg-transparent text-neutral-700 dark:border-neutral-400 dark:text-neutral-200",
  // 글이 길어 글자를 크게 키우면 카드보다 넓어진다. 그때는 두 줄이 된다.
  unopened:
    "max-w-full border border-dashed border-neutral-500 bg-transparent text-neutral-700 dark:border-neutral-400 dark:text-neutral-200",
};

/**
 * 회차를 셋으로 가르는 표시. 색만이 아니라 글자(`무료` / `이용권` / `아직 열지 않음`)와 테두리 모양이 다르다.
 * 어느 쪽인지는 읽기 계층(`accessOf`)이 정한다.
 */
export function AccessBadge({ round }: { round: PublicRound }) {
  const access = accessOf(round);
  return (
    <span
      className={`inline-flex min-h-7 shrink-0 items-center rounded-full px-3 text-sm font-semibold ${STYLES[access]}`}
    >
      {accessLabel(access)}
    </span>
  );
}
