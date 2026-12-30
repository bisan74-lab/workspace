import type { ReactNode } from "react";
import { numberRangeLabel, type SubjectNotice } from "@/lib/exams";
import { RichText } from "./question/rich-text";

/**
 * 과목의 이름이나 번호 줄(`children`) 바로 아래에 그 과목의 안내 글을 여닫는 줄로 놓는다. 여닫는 일은 브라우저의 `<details>`가 한다.
 * 안내가 없으면 `children` 그대로다: 빈 자리를 남기지 않아 안내가 없는 종목의 HTML이 달라지지 않는다.
 */
export function WithSubjectNotice({ notice, open, children }: { notice?: SubjectNotice; open: boolean; children: ReactNode }) {
  if (notice === undefined) return children;
  const title = `${notice.name} ${numberRangeLabel(notice)} 공통 안내`;
  return (
    <>
      {children}
      <details open={open} data-part="notice" className="my-1 rounded-lg border border-neutral-500 text-base dark:border-neutral-400">
        <summary className="min-h-12 cursor-pointer px-3 py-3 leading-snug font-semibold">{title}</summary>
        <p className="px-3 pb-3 leading-relaxed">
          <RichText text={notice.notice} place={{ number: notice.from, label: title }} />
        </p>
      </details>
    </>
  );
}
