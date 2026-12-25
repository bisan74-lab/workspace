import type { ReactNode } from "react";

/**
 * 가로로 밀리는 칸(넓은 표, 긴 수식). 쪽이 아니라 이 칸만 밀린다.
 * 키보드로 초점이 가고 이름이 있어야 손가락 없이도 밀어 볼 수 있다.
 * `scroll-cue`(app/globals.css)는 가려진 쪽 끝에 그림자를 보인다. 휴대폰에는 스크롤 막대가 보이지 않아,
 * 없으면 잘린 식이 거기서 끝난 식처럼 보인다.
 */
export function ScrollArea({
  label,
  inline = false,
  children,
}: {
  label: string;
  /** 글 사이에 놓는 칸(긴 수식). */
  inline?: boolean;
  children: ReactNode;
}) {
  if (inline) {
    // 밀리는 칸은 위아래와 오른쪽도 자른다. 지수의 위쪽과 기울인 끝 글자가 잘리지 않게 안쪽 여백을 두고,
    // 줄 사이가 벌어지지 않게 바깥 여백으로 되돌린다. inline-flex여야 글과 기준선이 맞는다.
    return (
      <span
        role="group"
        tabIndex={0}
        aria-label={label}
        className="scroll-cue -my-1 inline-flex max-w-full overflow-x-auto py-1 pr-1"
      >
        {children}
      </span>
    );
  }
  return (
    <div role="group" tabIndex={0} aria-label={label} className="scroll-cue overflow-x-auto">
      {children}
    </div>
  );
}
