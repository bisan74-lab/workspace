import { type FocusEvent, useEffectEvent, useLayoutEffect, useRef } from "react";

/**
 * 초점이 있던 것이 스스로 사라질 때(다른 탭이 저장을 바꾼 때, 시간이 끝난 때) 초점이 `body`로 떨어지지 않게 한다(W-5c).
 * 돌려준 것을 지켜볼 요소에 붙인다. `rescue`는 사라진 것의 남아 있는 가장 가까운 조상을 받아 초점을 보낼 곳을 준다.
 */
export function useKeepFocus(rescue: (near: Element | undefined) => HTMLElement | null | undefined) {
  /** 초점이 있는 것과 그 조상들. 사라진 뒤에는 조상을 알 수 없어 미리 적어 둔다. */
  const held = useRef<Element[]>([]);

  const check = useEffectEvent(() => {
    const [target, ...ancestors] = held.current;
    if (target === undefined || target.isConnected || document.activeElement !== document.body) return;
    held.current = [];
    rescue(ancestors.find((element) => element.isConnected))?.focus({ preventScroll: true });
  });

  // 누른 단추가 스스로 초점을 보내는 일이 먼저다. 그 일이 끝난 뒤에도 초점이 없을 때만 보낸다.
  useLayoutEffect(() => {
    if (held.current[0]?.isConnected === false) queueMicrotask(() => check());
  });

  return {
    onFocus(event: FocusEvent): void {
      held.current = [];
      for (let element: Element | null = event.target; element !== null; element = element.parentElement) held.current.push(element);
    },
    onBlur(event: FocusEvent): void {
      // 창이 뒤로 갔을 때도 온다. 그때는 초점이 그대로 있다.
      if (document.activeElement !== event.target) held.current = [];
    },
  };
}
