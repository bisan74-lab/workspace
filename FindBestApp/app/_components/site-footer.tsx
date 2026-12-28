import { FOOTER_NOTICES } from "@/lib/attribution";
import { NoticeText } from "./notice-text";

/** 모든 쪽(없는 주소 화면 포함)의 꼬리말. 글은 lib/attribution.ts에 있다. */
export function SiteFooter() {
  return (
    <footer className="border-t border-neutral-200 dark:border-neutral-800">
      <ul className="mx-auto flex w-full max-w-page flex-col gap-1 px-5 py-6 text-sm leading-relaxed break-keep text-neutral-600 dark:text-neutral-400">
        {FOOTER_NOTICES.map((sentence, index) => (
          <li key={index}>
            <NoticeText sentence={sentence} />
          </li>
        ))}
      </ul>
    </footer>
  );
}
