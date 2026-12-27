// @vitest-environment node
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { canOpen, type Grant, grantsFromPass, signPass } from "@/lib/entitlement";
import { OPEN_ROUNDS } from "@/lib/open-rounds";

// 이용권 판정(M-1b). 열쇠는 눈에 보이게 가짜인 글만 쓴다. 실제로 쓸 꼴의 열쇠를 저장소에 적지 않는다.

const SECRET = "가짜 열쇠 ".repeat(4);
const OTHER_SECRET = "다른 가짜 열쇠 ".repeat(4);
const NOW = Date.UTC(2026, 11, 26);
const HOUR = 3_600_000;
const GRANT: Grant = { examId: "gongin", expiresAt: NOW + HOUR };

/** 약속한 꼴을 구현과 따로 적은 것. 어떤 글이든 올바르게 서명한다. */
function signRaw(content: string, { secret = SECRET, prefix = "pass:v1:" } = {}): string {
  const body = Buffer.from(content, "utf8").toString("base64url");
  return `${body}.${createHmac("sha256", secret).update(prefix + body).digest("base64url")}`;
}

const spies = () => (["log", "info", "warn", "error", "debug"] as const).map((name) => vi.spyOn(console, name));
let consoleSpies: ReturnType<typeof spies> = [];

beforeEach(() => {
  consoleSpies = spies();
});

// 어떤 값을 줘도 아무것도 찍지 않는다(열쇠와 쿠키 값이 로그에 남지 않는다).
afterEach(() => {
  const calls = consoleSpies.flatMap((spy) => spy.mock.calls);
  vi.restoreAllMocks();
  expect(calls).toEqual([]);
});

describe("canOpen", () => {
  const listed = { examId: "gongin", year: 2025, free: false };
  const unlisted = { examId: "gongin", year: 2018, free: false };
  const other: Grant = { examId: "other", expiresAt: NOW + HOUR };

  test.each([
    // 목록에 있다, 그 종목의 이용권이다, 기한 안이다
    [true, true, true, true],
    [true, true, false, false],
    [true, false, true, false],
    [true, false, false, false],
    [false, true, true, false],
    [false, true, false, false],
    [false, false, true, false],
    [false, false, false, false],
  ])("잠긴 회차: 목록 %s, 종목 %s, 기한 %s이면 %s", (inList, sameExam, inTime, expected) => {
    const grant = { examId: sameExam ? "gongin" : "other", expiresAt: NOW + (inTime ? 1 : -1) };
    expect(canOpen(inList ? listed : unlisted, [grant], NOW)).toBe(expected);
  });

  test("기한과 같은 순간은 닫히고, 1밀리초 앞은 열린다", () => {
    expect(canOpen(listed, [GRANT], GRANT.expiresAt - 1)).toBe(true);
    expect(canOpen(listed, [GRANT], GRANT.expiresAt)).toBe(false);
  });

  test("무료 회차는 이용권이 없어도, 목록에 없어도 열린다", () => {
    for (const grants of [[], [GRANT], [other], [{ ...GRANT, expiresAt: 0 }]]) {
      expect(canOpen({ examId: "gongin", year: 2026, free: true }, grants, NOW)).toBe(true);
      expect(canOpen({ examId: "other", year: 1999, free: true }, grants, NOW)).toBe(true);
    }
  });

  test("이용권이 없으면 닫히고, 여럿이면 하나만 맞아도 열린다", () => {
    expect(canOpen(listed, [], NOW)).toBe(false);
    expect(canOpen(listed, [other, { ...GRANT, expiresAt: NOW }, GRANT], NOW)).toBe(true);
    // 종목은 맞고 지난 것과, 기한은 남고 종목이 다른 것이 합쳐져 열리지 않는다
    expect(canOpen(listed, [other, { ...GRANT, expiresAt: NOW }], NOW)).toBe(false);
  });

  test("지금 시각이나 기한이 NaN이면 닫힌다", () => {
    expect(canOpen(listed, [GRANT], Number.NaN)).toBe(false);
    expect(canOpen(listed, [{ ...GRANT, expiresAt: Number.NaN }], NOW)).toBe(false);
  });

  test.each(["constructor", "__proto__", "toString", ""])("종목이 %j인 회차는 그 종목의 이용권이 있어도 닫힌다", (examId) => {
    const grants = grantsFromPass(signPass({ examId, expiresAt: NOW + HOUR }, SECRET), SECRET);
    expect(grants).toEqual([{ examId, expiresAt: NOW + HOUR }]);
    expect(canOpen({ examId, year: 2025, free: false }, grants, NOW)).toBe(false);
  });
});

describe("열린 회차 목록", () => {
  test("공인중개사 열 회차이고, 그 밖의 연도는 이용권이 있어도 닫힌다", () => {
    const open = [2014, 2015, 2016, 2019, 2020, 2021, 2022, 2023, 2024, 2025];
    expect(OPEN_ROUNDS).toEqual([{ examId: "gongin", years: open }]);
    const years = Array.from({ length: 40 }, (_, i) => 2000 + i);
    expect(years.filter((year) => canOpen({ examId: "gongin", year, free: false }, [GRANT], NOW))).toEqual(open);
  });
});

describe("grantsFromPass", () => {
  test("올바른 쿠키에서 종목과 기한이 그대로 나온다. 기한이 지난 것도 나온다(기한은 canOpen이 본다)", () => {
    expect(grantsFromPass(signPass(GRANT, SECRET), SECRET)).toEqual([GRANT]);
    const past = { ...GRANT, expiresAt: NOW - HOUR };
    expect(grantsFromPass(signPass(past, SECRET), SECRET)).toEqual([past]);
  });

  test("쿠키에 담는 것은 판, 종목, 기한뿐이고 서명하는 글은 pass:v1:으로 시작한다", () => {
    const pass = signPass(GRANT, SECRET);
    const content = Buffer.from(pass.split(".")[0], "base64url").toString("utf8");
    expect(JSON.parse(content)).toEqual({ v: 1, exam: "gongin", exp: NOW + HOUR });
    expect(pass).toBe(signRaw(content));
    // 받은 값에 다른 것이 붙어 있어도 담지 않는다
    expect(signPass({ ...GRANT, email: "a@example.test" } as Grant, SECRET)).toBe(pass);
  });

  test("열쇠가 없거나 32바이트보다 짧으면 닫힌다(글자 수가 아니라 바이트로 센다)", () => {
    const content = JSON.stringify({ v: 1, exam: "gongin", exp: NOW + HOUR });
    const bytes31 = `${"가".repeat(10)}x`;
    const bytes32 = `${"가".repeat(10)}xx`;
    expect([Buffer.byteLength(bytes31), Buffer.byteLength(bytes32)]).toEqual([31, 32]);
    expect(grantsFromPass(signRaw(content, { secret: bytes32 }), bytes32)).toEqual([GRANT]);
    expect(grantsFromPass(signRaw(content, { secret: bytes31 }), bytes31)).toEqual([]);
    expect(grantsFromPass(signRaw(content, { secret: "" }), "")).toEqual([]);
    expect(grantsFromPass(signRaw(content), undefined)).toEqual([]);
  });

  test("짧은 열쇠로는 서명도 하지 않고, 던지는 글에 열쇠가 없다", () => {
    const short = "짧은 가짜";
    expect(() => signPass(GRANT, short)).toThrow(/32바이트/);
    expect(() => signPass(GRANT, short)).not.toThrow(new RegExp(short));
  });

  test("쿠키가 없거나 비었거나 점이 하나가 아니면 닫힌다", () => {
    const pass = signPass(GRANT, SECRET);
    const [body, signature] = pass.split(".");
    const broken = [undefined, "", ".", "..", body, signature, `${body}${signature}`, `${pass}.`, `.${pass}`, `${body}.${signature}.${signature}`, `${body}.`, `.${signature}`, `${body}..${signature}`];
    for (const value of broken) expect(grantsFromPass(value, SECRET)).toEqual([]);
  });

  test("4,096자까지만 읽는다. 넘으면 서명이 맞아도 닫힌다", () => {
    const passOf = (length: number) => signPass({ examId: "가".repeat(900) + "x".repeat(length), expiresAt: NOW }, SECRET);
    const lengths = new Map<number, string>();
    for (let i = 0; i < 400; i += 1) lengths.set(passOf(i).length, passOf(i));
    const longest = lengths.get(4096);
    const tooLong = lengths.get(4098); // base64url의 길이는 4로 나눈 나머지가 1일 수 없어 4,097자인 값은 없다
    expect(longest).toHaveLength(4096);
    expect(tooLong).toHaveLength(4098);
    expect(grantsFromPass(longest, SECRET)).toHaveLength(1);
    expect(grantsFromPass(tooLong, SECRET)).toEqual([]);
  });

  test("다른 열쇠, 다른 용도, 다른 판으로 서명한 값은 닫힌다", () => {
    const content = JSON.stringify({ v: 1, exam: "gongin", exp: NOW + HOUR });
    expect(grantsFromPass(signRaw(content), SECRET)).toEqual([GRANT]);
    expect(grantsFromPass(signRaw(content, { secret: OTHER_SECRET }), SECRET)).toEqual([]);
    for (const prefix of ["", "pass:", "pass:v2:", "login:v1:"]) {
      expect(grantsFromPass(signRaw(content, { prefix }), SECRET)).toEqual([]);
    }
  });

  test.each([
    ["JSON이 아님", "이용권"],
    ["빈 글", ""],
    ["null", "null"],
    ["배열", `[1,"gongin",${NOW + HOUR}]`],
    ["글자", '"gongin"'],
    ["모르는 판", `{"v":2,"exam":"gongin","exp":${NOW + HOUR}}`],
    ["글자로 적은 판", `{"v":"1","exam":"gongin","exp":${NOW + HOUR}}`],
    ["판이 없음", `{"exam":"gongin","exp":${NOW + HOUR}}`],
    ["기한이 글자", `{"v":1,"exam":"gongin","exp":"${NOW + HOUR}"}`],
    ["기한이 null", '{"v":1,"exam":"gongin","exp":null}'],
    ["기한이 없음", '{"v":1,"exam":"gongin"}'],
    ["기한이 NaN", '{"v":1,"exam":"gongin","exp":NaN}'],
    ["기한이 무한대로 읽히는 수", '{"v":1,"exam":"gongin","exp":1e999}'],
    ["종목이 숫자", `{"v":1,"exam":1,"exp":${NOW + HOUR}}`],
    ["종목이 배열", `{"v":1,"exam":["gongin"],"exp":${NOW + HOUR}}`],
    ["종목이 없음", `{"v":1,"exp":${NOW + HOUR}}`],
    ["모르는 값이 더 있음", `{"v":1,"exam":"gongin","exp":${NOW + HOUR},"all":true}`],
  ])("서명은 맞지만 내용이 다르면 닫힌다: %s", (_, content) => {
    expect(grantsFromPass(signRaw(content), SECRET)).toEqual([]);
  });

  test("NaN과 무한대는 서명해도 이용권이 되지 않는다", () => {
    for (const expiresAt of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(grantsFromPass(signPass({ ...GRANT, expiresAt }, SECRET), SECRET)).toEqual([]);
    }
  });

  test("서명이 틀리면 내용을 풀지 않는다", () => {
    const parse = vi.spyOn(JSON, "parse");
    expect(grantsFromPass(signPass(GRANT, OTHER_SECRET), SECRET)).toEqual([]);
    expect(parse).not.toHaveBeenCalled();
    // 지켜보는 자리가 맞는지: 서명이 맞으면 푼다
    expect(grantsFromPass(signPass(GRANT, SECRET), SECRET)).toEqual([GRANT]);
    expect(parse).toHaveBeenCalledTimes(1);
  });

  test("서명의 길이가 다르거나 ASCII가 아니어도 던지지 않고 닫힌다", () => {
    const [body, signature] = signPass(GRANT, SECRET).split(".");
    const others = [signature.slice(1), `${signature}A`, `${signature}=`, `${signature.slice(1)}가`, "가".repeat(43), "\u0000"];
    for (const other of others) expect(grantsFromPass(`${body}.${other}`, SECRET)).toEqual([]);
  });

  test("어느 자리의 글자를 다른 글자로 바꿔도 닫힌다", () => {
    const pass = signPass(GRANT, SECRET);
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_+/=. 가";
    let tried = 0;
    for (let at = 0; at < pass.length; at += 1) {
      for (const letter of letters) {
        if (letter === pass[at]) continue;
        tried += 1;
        const found = grantsFromPass(pass.slice(0, at) + letter + pass.slice(at + 1), SECRET);
        if (found.length > 0) throw new Error(`${at}번째 글자를 바꾼 쿠키가 통했다`);
      }
    }
    expect(tried).toBe(pass.length * (letters.length - 1));
  });
});
