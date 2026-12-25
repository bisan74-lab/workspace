import type { NoticeSentence } from "@/lib/attribution";

/** 출처 표시·꼬리말의 문장 하나를 그린다. 링크 토막은 `<a>`로, 나머지는 글자로 둔다. */
export function NoticeText({ sentence }: { sentence: NoticeSentence }) {
  return (
    <>
      {sentence.map((part, index) =>
        part.href === undefined ? (
          part.text
        ) : (
          <a
            key={index}
            href={part.href}
            className="inline-block py-1 font-medium underline underline-offset-4"
          >
            {part.text}
          </a>
        ),
      )}
    </>
  );
}
