import { cookies } from "next/headers";
import { type Grant, grantsFromPass } from "./entitlement.ts";

// 이 요청이 가진 이용권을 읽는 곳. 이용권의 출처가 바뀌면(계정, 스토어 결제) 이 파일만 바꾼다.
// 여는지는 여기서 정하지 않는다. 읽은 목록을 `lib/entitlement.ts`의 `canOpen`에 준다.

const PASS_COOKIE = "pass";

/**
 * 요청의 쿠키에서 이용권을 읽는다. 없거나 믿을 수 없으면 빈 배열이다.
 * 쿠키를 먼저 읽으므로 열쇠가 없어도 이 함수를 부른 쪽은 요청 때 그려진다.
 * `cookies()`가 던지는 것은 잡지 않는다(Next.js가 미리 만들 수 없는 쪽을 가려내는 신호다).
 */
export async function readGrants(): Promise<readonly Grant[]> {
  const pass = (await cookies()).get(PASS_COOKIE)?.value;
  return grantsFromPass(pass, process.env.PASS_SECRET);
}
