import type { ChoiceFigure, FigureBlock } from "@/lib/content";
import type { FigureImage, FigureImages } from "@/lib/content/figures";
import { type QuestionPlace, RichText } from "./rich-text";

/**
 * 원본에서 자른 그림. 바이트를 HTML 안에 넣는다: 따로 주소가 있으면 잠긴 회차의 그림을 그 주소로 받을 수 있다.
 * 칸보다 넓으면 칸에 맞춰 줄어들고 원래보다 커지지 않는다. 검은 선과 글자라 어두운 배색에서도 바탕은 희다.
 */
function FigurePicture({
  figure,
  image,
  place,
  className,
}: {
  figure: ChoiceFigure;
  image: FigureImage | undefined;
  place: QuestionPlace;
  className: string;
}) {
  if (image === undefined) throw new Error(`${place.label}: 그림 ${figure.file}을 받지 못해 그릴 수 없습니다`);
  // eslint-disable-next-line @next/next/no-img-element -- `next/image`는 그림마다 받는 주소를 만든다.
  return <img {...image} alt={figure.alt} className={`${className} h-auto max-w-full bg-white`} />;
}

/** 지문과 보기 사이의 그림. 크기를 적어 두어 불러오는 동안 쪽이 튀지 않는다. */
export function FigureView({
  figure,
  image,
  place,
}: {
  figure: FigureBlock;
  image: FigureImage | undefined;
  place: QuestionPlace;
}) {
  return (
    <div data-part="figure">
      <FigurePicture figure={figure} image={image} place={place} className="mx-auto" />
    </div>
  );
}

/** 보기의 줄에 그림이 있을 때 더하는 모양. 번호와 그림의 높이 가운데를 맞춘다. 그림만 있으면 좁은 칸에서 번호 아래로 내려간다. */
export function choiceFigureRow(text: string): string {
  return text === "" ? "flex-wrap items-center" : "items-baseline";
}

/**
 * 그림이 있는 보기의 번호 뒤: 글, 그 뒤에 그림. 한 줄에 들지 않으면 그림이 글 아래로 내려간다.
 * 그림의 높이는 `4rem`까지다. 폭과 높이를 모두 `auto`로 두어야 높이가 잘릴 때 폭도 같이 줄어 비가 그대로다.
 */
export function FiguredChoice({
  text,
  figure,
  figures,
  place,
  scrollMath,
}: {
  text: string;
  figure: ChoiceFigure;
  figures: FigureImages | undefined;
  place: QuestionPlace;
  scrollMath?: boolean;
}) {
  const picture = (
    <FigurePicture figure={figure} image={figures?.get(figure.file)} place={place} className="max-h-16 w-auto" />
  );
  if (text === "") return <span className="min-w-0 flex-[1_1_10rem]">{picture}</span>;
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="min-w-0">
        <RichText text={text} place={place} scrollMath={scrollMath} />
      </span>
      <span className="min-w-0">{picture}</span>
    </span>
  );
}
