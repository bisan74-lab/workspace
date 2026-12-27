import type { FigureBlock } from "@/lib/content";
import type { FigureImage } from "@/lib/content/figures";
import type { QuestionPlace } from "./rich-text";

/**
 * 원본에서 자른 그림. 바이트를 HTML 안에 넣는다: 따로 주소가 있으면 잠긴 회차의 그림을 그 주소로 받을 수 있다.
 * 크기를 적어 두어 불러오는 동안 쪽이 튀지 않고, 칸보다 넓으면 칸에 맞춰 줄어든다. 원래보다 커지지는 않는다.
 * 검은 선과 글자라 어두운 배색에서도 바탕은 희다.
 */
export function FigureView({
  figure,
  image,
  place,
}: {
  figure: FigureBlock;
  image: FigureImage | undefined;
  place: QuestionPlace;
}) {
  if (image === undefined) throw new Error(`${place.label}: 그림 ${figure.file}을 받지 못해 그릴 수 없습니다`);
  return (
    <div data-part="figure">
      {/* eslint-disable-next-line @next/next/no-img-element -- `next/image`는 그림마다 받는 주소를 만든다. */}
      <img {...image} alt={figure.alt} className="mx-auto h-auto max-w-full bg-white" />
    </div>
  );
}
