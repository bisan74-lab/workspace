// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
import { signPass } from "@/lib/entitlement";
import { readGrants } from "@/lib/read-grants";

// 요청의 쿠키 `pass`와 환경 변수 `PASS_SECRET`을 읽는 자리(M-1b). 요청은 흉내 낸다.

const jar = vi.hoisted(() => new Map<string, string>());
const cookies = vi.hoisted(() => vi.fn());
vi.mock("next/headers", () => ({ cookies }));

const SECRET = "가짜 열쇠 ".repeat(4);
const GRANT = { examId: "gongin", expiresAt: 1_800_000_000_000 };

function givenRequest(pass?: string) {
  jar.clear();
  if (pass !== undefined) jar.set("pass", pass);
  cookies.mockResolvedValue({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  cookies.mockReset();
});

test("쿠키 `pass`와 `PASS_SECRET`이 맞으면 이용권이 나온다", async () => {
  vi.stubEnv("PASS_SECRET", SECRET);
  givenRequest(signPass(GRANT, SECRET));
  expect(await readGrants()).toEqual([GRANT]);
});

test("쿠키가 없거나, 이름이 다르거나, 깨졌으면 빈 배열이다", async () => {
  vi.stubEnv("PASS_SECRET", SECRET);
  givenRequest();
  expect(await readGrants()).toEqual([]);
  jar.set("Pass", signPass(GRANT, SECRET));
  expect(await readGrants()).toEqual([]);
  givenRequest("깨진 값");
  expect(await readGrants()).toEqual([]);
});

test("`PASS_SECRET`이 없거나 비었으면 올바른 쿠키도 빈 배열이고, 그래도 쿠키는 읽는다(미리 만든 쪽이 되지 않는다)", async () => {
  for (const secret of [undefined, ""]) {
    vi.stubEnv("PASS_SECRET", secret);
    givenRequest(signPass(GRANT, SECRET));
    cookies.mockClear();
    expect(await readGrants()).toEqual([]);
    expect(cookies).toHaveBeenCalledTimes(1);
  }
});

test("`cookies()`가 던진 것은 삼키지 않는다", async () => {
  cookies.mockRejectedValue(new Error("요청 밖"));
  await expect(readGrants()).rejects.toThrow("요청 밖");
});
