import { useEffect, useEffectEvent, useRef } from "react";

// 푸는 화면에서 휴대폰의 뒤로 가기를 받는 기록 층(W-2c). 주소를 바꾸지 않고 기록 하나를 쌓아, 뒤로 한 번은 이 화면이 받고 두 번이면 떠난다.
// 층 위인지는 변수로 들고 있지 않고 늘 `history.state`에서 읽는다. 새로 고친 뒤와 다른 쪽에 갔다 온 뒤에도 맞다.

const onLayer = (): boolean => window.history.state?.cbtLayer === true;

/**
 * `wanted`인 화면(푸는 중, 채점한 문항)에서만 층을 하나 둔다.
 * 사용자가 뒤로·앞으로 가면 `onMove`에 층 위인지를 준다. `onMove`는 화면을 바로(`flushSync`) 바꿔야 한다.
 */
export function useBackLayer(ready: boolean, wanted: boolean, onMove: (onLayer: boolean) => void): void {
  /** 스스로 내려오는 중인가. 그때의 `popstate`는 사용자가 뒤로 간 것이 아니다. */
  const stepping = useRef(false);

  const stepDown = useEffectEvent(() => {
    if (!ready || wanted || stepping.current || !onLayer()) return;
    stepping.current = true;
    window.history.back();
  });

  // 층이 필요 없는 화면이 되면 내려온다. 두면 그 화면에서 뒤로 가기가 한 번 헛돈다.
  useEffect(() => stepDown(), [ready, wanted]);

  // 브라우저는 누르지 않았는데 쌓은 기록을 건너뛴다. 그래서 누른 때에만, 누른 일이 화면을 바꾼 뒤에 쌓는다.
  const onClick = useEffectEvent((event: MouseEvent) => {
    if (event.target instanceof Element && event.target.closest("a[href]") !== null) {
      // 다른 쪽에 갔다 오면 브라우저가 보던 자리를 되살리게 돌려놓는다.
      window.history.scrollRestoration = "auto";
    } else if (wanted && !onLayer()) {
      // 뒤로 온 화면이 앞 화면의 스크롤 자리가 아니라 맨 위에서 시작하게 한다. 새 기록도 이 값을 물려받는다.
      window.history.scrollRestoration = "manual";
      window.history.pushState({ cbtLayer: true }, "");
    }
  });

  const onPopState = useEffectEvent((path: string) => {
    const own = stepping.current;
    stepping.current = false;
    // 다른 쪽으로 가는 길이면 그 쪽에 맡긴다.
    if (own || window.location.pathname !== path) return;
    onMove(onLayer());
    stepDown();
  });

  useEffect(() => {
    const path = window.location.pathname;
    const click = (event: MouseEvent) => onClick(event);
    const popState = () => onPopState(path);
    window.addEventListener("click", click);
    window.addEventListener("popstate", popState);
    return () => {
      window.removeEventListener("click", click);
      window.removeEventListener("popstate", popState);
    };
  }, []);
}
