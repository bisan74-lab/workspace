import type { Question } from "@/lib/content";
import type { FigureImages } from "@/lib/content/figures";
import { choiceFigureRow, FiguredChoice } from "./figure-view";
import { CHOICE_MARKS } from "./marks";
import { hasWideMath, type QuestionPlace, RichText } from "./rich-text";
import { choiceName } from "./spoken-text";

/** 라디오 하나. 고른 값은 React가 쥐지 않는다(`checked`를 주지 않는다). 푸는 화면의 브라우저 조각이 바깥에서 듣고 칠한다. */
function Radio({ place, index, texts }: { place: QuestionPlace; index: number; texts: readonly string[] }) {
  return (
    <input
      type="radio"
      name={`q-${place.number}`}
      value={index + 1}
      aria-label={choiceName(index, texts, place)}
      className="size-5 shrink-0 self-center accent-neutral-900 dark:scheme-dark dark:accent-neutral-100"
    />
  );
}

/** 고르는 보기 다섯(푸는 화면, 문항 쪽). 읽는 화면의 `ChoicesView`와 글과 그림이 같고, 줄 전체를 눌러 고른다. */
export function ChoicePicker({
  question,
  place,
  figures,
}: {
  question: Question;
  place: QuestionPlace;
  figures?: FigureImages;
}) {
  return (
    // fieldset의 기본 폭은 내용의 폭이라 넓은 표가 화면을 넘친다. `min-w-0`이 있어야 표만 밀린다.
    <fieldset className="min-w-0">
      <legend className="sr-only">{`${place.number}번 보기`}</legend>
      {question.choiceHeaders === undefined ? (
        <div className="flex flex-col gap-2">
          {question.choices.map((choice, index) => {
            const figure = question.choiceFigures?.[index];
            // 긴 수식은 옆에 들어가지 않으면 번호 아래로 내려가고(`flex-wrap`), 그래도 넘치면 수식이 아니라 줄이 밀린다.
            // 밀리는 줄은 Tab이 멈추는 곳이 된다: 크롬은 안에 Tab으로 갈 것이 없는 밀리는 칸에 스스로 초점을 주는데,
            // 라디오는 묶음에서 하나만 Tab으로 간다. 막지 않는다. 글쇠만 쓰는 사람이 화살표로 식의 끝을 보는 길이다.
            return (
              <label
                key={index}
                className={`flex min-h-12 cursor-pointer has-disabled:cursor-default ${figure === undefined ? "items-baseline" : choiceFigureRow(choice)} gap-1.5 rounded-lg border border-neutral-300 px-2 py-2.5 has-checked:border-neutral-900 has-checked:ring-2 has-checked:ring-neutral-900 dark:border-neutral-700 dark:has-checked:border-neutral-100 dark:has-checked:ring-neutral-100 ${hasWideMath(choice) ? "scroll-cue flex-wrap overflow-x-auto" : ""}`}
              >
                <Radio place={place} index={index} texts={figure === undefined ? [choice] : [choice, figure.alt]} />
                <span className="shrink-0">{CHOICE_MARKS[index]}</span>
                {figure === undefined ? (
                  <span className="min-w-0">
                    <RichText text={choice} place={place} scrollMath={false} />
                  </span>
                ) : (
                  <FiguredChoice text={choice} figure={figure} figures={figures} place={place} scrollMath={false} />
                )}
              </label>
            );
          })}
        </div>
      ) : (
        <ColumnPicker headers={question.choiceHeaders} choices={question.choices} place={place} />
      )}
    </fieldset>
  );
}

/**
 * 열 머리글이 있는 보기. 라벨은 첫 칸에만 있고, 나머지 칸을 누른 것은 브라우저 조각이 `data-choice-row`로 듣는다.
 * 라벨을 줄 전체에 덮는 CSS는 쓰지 않는다: `tr`의 `position`을 모르는 브라우저에서는 마지막 줄의 라벨이 표를 다 덮는다.
 */
function ColumnPicker({
  headers,
  choices,
  place,
}: {
  headers: readonly string[];
  choices: readonly (readonly string[])[];
  place: QuestionPlace;
}) {
  return (
    <div className="scroll-cue overflow-x-auto p-0.5">
      <table className="w-full border-collapse text-left align-baseline">
        <tbody>
          <tr className="align-bottom">
            <td />
            {headers.map((header, index) => (
              <th key={index} scope="col" className="py-1.5 pr-3 font-semibold last:pr-0">
                <RichText text={header} place={place} scrollMath={false} />
              </th>
            ))}
          </tr>
          {choices.map((cells, row) => (
            <tr
              key={row}
              data-choice-row=""
              className="cursor-pointer has-disabled:cursor-default border-t border-neutral-300 align-baseline has-checked:outline-2 has-checked:-outline-offset-2 has-checked:outline-neutral-900 dark:border-neutral-700 dark:has-checked:outline-neutral-100"
            >
              <th scope="row" className="font-normal">
                <label className="flex min-h-12 cursor-pointer has-disabled:cursor-default items-baseline gap-1.5 px-2 py-2.5">
                  <Radio
                    place={place}
                    index={row}
                    texts={cells.flatMap((cell, column) => [headers[column], cell])}
                  />
                  <span>{CHOICE_MARKS[row]}</span>
                </label>
              </th>
              {cells.map((cell, index) => (
                <td key={index} className="py-2.5 pr-3 last:pr-2">
                  <RichText text={cell} place={place} scrollMath={false} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
