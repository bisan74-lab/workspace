import { onlyStageNotice } from "@/lib/exams";

/** 종목 홈과 회차 쪽의 제목. 한 차수만 싣는 종목이면 그것을 알리는 글이 바로 아래에 붙는다. */
export function PageTitle({ title, onlyStage }: { title: string; onlyStage?: number }) {
  const heading = <h1 className="text-2xl font-bold tracking-tight">{title}</h1>;
  if (onlyStage === undefined) return heading;
  return (
    <>
      {heading}
      <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">{onlyStageNotice(onlyStage)}</p>
    </>
  );
}
