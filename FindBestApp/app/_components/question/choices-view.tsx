import type { Question } from "@/lib/content";
import type { FigureImages } from "@/lib/content/figures";
import { choiceFigureRow, FiguredChoice } from "./figure-view";
import { CHOICE_MARKS } from "./marks";
import { type QuestionPlace, RichText } from "./rich-text";
import { ScrollArea } from "./scroll-area";

/** 보기 다섯. 언제나 한 줄에 하나씩 세로로 둔다. 열 머리글이 있는 문항은 열이 맞는 표로 그린다. */
export function ChoicesView({
  question,
  place,
  figures,
}: {
  question: Question;
  place: QuestionPlace;
  figures?: FigureImages;
}) {
  if (question.choiceHeaders === undefined) {
    return (
      <ol className="flex flex-col gap-2.5">
        {question.choices.map((choice, index) => {
          const figure = question.choiceFigures?.[index];
          return (
            <li key={index} className={`flex ${figure === undefined ? "items-baseline" : choiceFigureRow(choice)} gap-2`}>
              <span className="shrink-0">{CHOICE_MARKS[index]}</span>
              {figure === undefined ? (
                <span className="min-w-0">
                  <RichText text={choice} place={place} />
                </span>
              ) : (
                <FiguredChoice text={choice} figure={figure} figures={figures} place={place} />
              )}
            </li>
          );
        })}
      </ol>
    );
  }
  return (
    <ScrollArea label={`${place.number}번 보기`}>
      <table className="w-full border-collapse text-left align-baseline">
        <tbody>
          <tr className="align-bottom">
            <td />
            {question.choiceHeaders.map((header, index) => (
              <th key={index} scope="col" className="py-1.5 pr-3 font-semibold last:pr-0">
                <RichText text={header} place={place} scrollMath={false} />
              </th>
            ))}
          </tr>
          {question.choices.map((cells, row) => (
            <tr key={row} className="border-t border-neutral-300 align-baseline dark:border-neutral-700">
              <th scope="row" className="py-1.5 pr-2 font-normal">
                {CHOICE_MARKS[row]}
              </th>
              {cells.map((cell, index) => (
                <td key={index} className="py-1.5 pr-3 last:pr-0">
                  <RichText text={cell} place={place} scrollMath={false} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollArea>
  );
}
