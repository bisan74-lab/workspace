// 저장을 읽기만 하는 화면(결과 화면의 다른 교시, 홈의 "이어 풀기")이 쓰는 것. React의 `useSyncExternalStore`에 넣는다.

/** 저장된 글. 저장소가 막혀 있으면 없는 것과 같다. 이름을 읽는 것만으로 던지는 브라우저가 있어 그것까지 감싼다. */
export function readItem(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** 다른 탭에서 바꾼 것과, 뒤로 가기 캐시에 있는 동안 바뀐 것을 듣는다. */
export function watchStorage(look: () => void): () => void {
  window.addEventListener("storage", look);
  window.addEventListener("pageshow", look);
  return () => {
    window.removeEventListener("storage", look);
    window.removeEventListener("pageshow", look);
  };
}
