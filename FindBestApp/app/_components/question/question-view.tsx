import { questionSource, type SourceNoticeRound } from "@/lib/attribution";
import type { Block, Question } from "@/lib/content";
import type { FigureImages } from "@/lib/content/figures";
import { questionTitle } from "@/lib/exams";
import { BoxView } from "./box-view";
import { ChoicePicker } from "./choice-picker";
import { ChoicesView } from "./choices-view";
import { FigureView } from "./figure-view";
import { type QuestionPlace, RichText } from "./rich-text";
import { TableView } from "./table-view";

/** 지문과 보기 사이의 블록 하나. 각주는 표에 딸린 글이라 표 쪽으로 조금 당긴다. */
function BlockView({ block, place, figures }: { block: Block; place: QuestionPlace; figures?: FigureImages }) {
  if (block.type === "box") return <BoxView box={block} place={place} />;
  if (block.type === "table") return <TableView table={block} place={place} />;
  if (block.type === "figure") return <FigureView figure={block} image={figures?.get(block.file)} place={place} />;
  return (
    <p data-part="footnote" className="-mt-1.5">
      <RichText text={block.text} place={place} />
    </p>
  );
}

/**
 * 문항 하나: 번호, 지문, 글상자와 표와 각주와 그림, 보기 다섯, 출처 한 줄. 서버에서만 그린다(수식 변환과 문항 자료가
 * 브라우저 자바스크립트로 가지 않는다). 브라우저 조각에서 쓸 때는 그려진 것을 `children`으로 넘긴다.
 * `pick`이면 보기가 라디오이고(푸는 화면, 문항 쪽), 제목은 h1 바로 아래 단계이며 초점을 받을 수 있다.
 */
export function QuestionView({
  round,
  session,
  question,
  figures,
  pick = false,
}: {
  round: SourceNoticeRound;
  session: { stage: number; period: number };
  question: Question;
  /** 그 교시의 그림들. 그림이 있는 문항인데 주지 않으면 던진다. */
  figures?: FigureImages;
  pick?: boolean;
}) {
  const { number } = question;
  const place: QuestionPlace = {
    number,
    label: questionTitle(round, session, number),
  };
  const headingId = `q-${number}-heading`;
  const Heading = pick ? "h2" : "h3";
  return (
    <article
      id={`q-${number}`}
      aria-labelledby={headingId}
      className="flex scroll-mt-4 flex-col gap-3 text-base leading-relaxed wrap-break-word"
    >
      <Heading id={headingId} tabIndex={pick ? -1 : undefined} className="text-lg font-bold">
        {`${number}번`}
      </Heading>
      <p data-part="stem">
        <RichText text={question.stem} place={place} />
      </p>
      {question.blocks.map((block, index) => (
        <BlockView key={index} block={block} place={place} figures={figures} />
      ))}
      {pick ? (
        <ChoicePicker question={question} place={place} figures={figures} />
      ) : (
        <ChoicesView question={question} place={place} figures={figures} />
      )}
      <p className="text-sm text-neutral-600 dark:text-neutral-400">{questionSource(round, session, number)}</p>
    </article>
  );
}
