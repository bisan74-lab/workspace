import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Vitest의 전역 API(globals)를 켜지 않았으므로 Testing Library가 스스로 정리하지 못한다.
// 테스트마다 렌더링한 화면을 지워, 앞 테스트의 화면이 다음 테스트에 남지 않게 한다.
afterEach(() => {
  cleanup();
});
