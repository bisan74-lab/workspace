import type { BoxBlock } from "@/lib/content";
import { type QuestionPlace, RichText } from "./rich-text";
import { TableView } from "./table-view";

/** 항목의 머리 기호(`○`, `-`, `ㄱ.`, `가.`, `1.`)와 그 뒤의 한 칸. */
const MARKER = /^(?:○|-|[ㄱ-ㅎ]\.|[가-힣]\.|\d{1,2}\.) /;

/** `level` 하나마다 들여쓰는 폭(글자 크기의 배수). */
const INDENT = 1.25;

/** 테두리 글상자. 항목은 원문 순서이고 `level`마다 한 단계씩 들여쓴다. */
export function BoxView({ box, place }: { box: BoxBlock; place: QuestionPlace }) {
  return (
    <div data-part="box" className="flex flex-col gap-1.5 border border-neutral-500 p-3">
      {box.items.map((item, index) => {
        const style = item.level === 0 ? undefined : { paddingLeft: `${item.level * INDENT}em` };
        if (item.type === "table") {
          return (
            <div key={index} data-level={item.level} style={style}>
              <TableView table={item} place={place} />
            </div>
          );
        }
        const marker = MARKER.exec(item.text)?.[0];
        if (marker === undefined) {
          return (
            <p key={index} data-level={item.level} style={style}>
              <RichText text={item.text} place={place} />
            </p>
          );
        }
        // 기호와 글을 나란한 두 칸에 두어 둘째 줄부터 기호 뒤 글에 맞춘다. 기호 뒤의 한 칸은 기호 칸에 남는다.
        return (
          <p key={index} data-level={item.level} style={style} className="flex items-baseline">
            <span className="shrink-0 whitespace-pre">{marker}</span>
            <span className="min-w-0">
              <RichText text={item.text.slice(marker.length)} place={place} />
            </span>
          </p>
        );
      })}
    </div>
  );
}
