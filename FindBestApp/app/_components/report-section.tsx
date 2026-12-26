import type { ReactNode } from "react";
import { BUTTON } from "./cbt/button";

// 오류 신고 링크 하나(W-6). 문항 쪽과 채점한 문항 다시 보기의 브라우저 조각이 함께 쓴다.
// 브라우저로 가는 조각이라 번호를 끼우는 일만 한다. 글과 주소는 서버에서 만든 것(report.tsx)을 받는다.

/** `href`에서 문항 번호가 들어갈 자리. `encodeURIComponent`가 그대로 두고, 받는 주소와 문항 이름에는 없는 글자다. */
export const NUMBER_PLACE = "~n~";

/** 한 교시의 신고 링크. 문항마다 만들지 않고 이것 하나에 번호만 끼운다. */
export interface Report {
  /** 번호 자리에 `NUMBER_PLACE`가 있는 `mailto:` 주소. */
  href: string;
  label: string;
  /** 링크 아래의 글. */
  notes: ReactNode;
}

export function ReportSection({ report, number }: { report: Report; number: number }) {
  return (
    <section className="flex flex-col gap-2">
      <a href={report.href.replaceAll(NUMBER_PLACE, `${number}`)} className={`${BUTTON} text-center`}>
        {report.label}
      </a>
      {report.notes}
    </section>
  );
}
