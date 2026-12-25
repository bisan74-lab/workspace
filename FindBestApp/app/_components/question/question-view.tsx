import { questionSource, type SourceNoticeRound } from "@/lib/attribution";
import type { Question } from "@/lib/content";
import { roundTitle, sessionTitle } from "@/lib/exams";
import { BoxView } from "./box-view";
import { ChoicesView } from "./choices-view";
import { type QuestionPlace, RichText } from "./rich-text";
import { TableView } from "./table-view";

/**
 * 문항 하나: 번호, 지문, 글상자와 표, 보기 다섯, 출처 한 줄. 서버에서만 그린다(수식 변환과 문항 자료가
 * 브라우저 자바스크립트로 가지 않는다). 브라우저 조각에서 쓸 때는 그려진 것을 `children`으로 넘긴다.
 */
export function QuestionView({
  round,
  session,
  question,
}: {
  round: SourceNoticeRound;
  session: { stage: number; period: number };
  question: Question;
}) {
  const { number } = question;
  const place: QuestionPlace = {
    number,
    label: `${roundTitle(round)} ${round.examName} ${sessionTitle(session)} ${number}번`,
  };
  const headingId = `q-${number}-heading`;
  return (
    <article
      id={`q-${number}`}
      aria-labelledby={headingId}
      className="flex scroll-mt-4 flex-col gap-3 text-base leading-relaxed wrap-break-word"
    >
      <h3 id={headingId} className="text-lg font-bold">
        {`${number}번`}
      </h3>
      <p data-part="stem">
        <RichText text={question.stem} place={place} />
      </p>
      {question.blocks.map((block, index) =>
        block.type === "box" ? (
          <BoxView key={index} box={block} place={place} />
        ) : (
          <TableView key={index} table={block} place={place} />
        ),
      )}
      <ChoicesView question={question} place={place} />
      <p className="text-sm text-neutral-600 dark:text-neutral-400">{questionSource(round, session, number)}</p>
    </article>
  );
}
