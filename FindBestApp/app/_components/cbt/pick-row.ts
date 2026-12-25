import type { MouseEvent } from "react";

/** 표로 된 보기는 첫 칸에만 라벨이 있다. 줄의 다른 곳을 누르면 그 줄의 라디오를 대신 누른다. 문항이 든 폼의 `onClick`에 준다. */
export function pickRow(event: MouseEvent<HTMLFormElement>): void {
  if (!(event.target instanceof Element) || event.target.closest("label") !== null) return;
  const radio = event.target.closest("[data-choice-row]")?.querySelector("input");
  radio?.focus({ preventScroll: true });
  radio?.click();
}
