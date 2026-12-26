import { createHmac, timingSafeEqual } from "node:crypto";
import { isRecord } from "./content/fields.ts";
import type { PublicRound } from "./exams/catalog.ts";
import { OPEN_ROUNDS } from "./open-rounds.ts";

// 이용권 판정. 이용권을 보고 회차를 여는지 정하는 곳은 여기의 `canOpen` 하나다.
// 모두 순수 함수다: 요청, 환경 변수, 지금 시각을 스스로 읽지 않고 받는다. 그것들을 읽는 곳은 `lib/read-grants.ts`다.
// `next.config.ts`가 읽기 계층을 거쳐 이 파일을 부를 수 있으므로 `next/*`를 가져오지 않고, 상대 경로에 `.ts`까지 적는다.
//
// 모르면 닫는다. 읽을 수 없는 쿠키는 까닭을 가리지 않고 이용권 없음(빈 배열)이다.
// 열쇠와 쿠키 값은 오류 글에도 넣지 않는다.
//
// 쿠키 값의 꼴은 `<내용>.<서명>`이다.
//   내용: `{"v":1,"exam":"<종목>","exp":<기한>}`을 base64url로 적은 것. 이 셋 말고는 담지 않는다(누구의 것인지 알 수 있는 값을 넣지 않는다).
//   서명: `pass:v1:<내용>`의 HMAC-SHA256을 base64url로 적은 것.

/** 종목 하나의 이용권 한 장. */
export interface Grant {
  examId: string;
  /** 기한(1970년부터의 밀리초, `Date.now()`와 같은 단위). 이 순간부터 닫힌다. */
  expiresAt: number;
}

const VERSION = 1;
/** 서명하는 글의 머리. 같은 열쇠로 다른 데 쓴 서명이 이용권으로 통하지 않게 용도와 판을 적는다. */
const SIGN_PREFIX = `pass:v${VERSION}:`;
const MIN_SECRET_BYTES = 32;
const MAX_PASS_LENGTH = 4096;

function isUsableSecret(secret: string | undefined): secret is string {
  return secret !== undefined && Buffer.byteLength(secret, "utf8") >= MIN_SECRET_BYTES;
}

function signatureOf(body: string, secret: string): string {
  return createHmac("sha256", secret).update(SIGN_PREFIX + body).digest("base64url");
}

/** 두 글을 걸린 시간으로 알아낼 수 없게 견준다. 풀어서가 아니라 적힌 글자 그대로 견주므로 같은 서명을 달리 적은 것도 다르다. */
function sameText(given: string, expected: string): boolean {
  const a = Buffer.from(given, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** 서명이 맞은 내용을 이용권으로 읽는다. 꼴이 조금이라도 다르면 null이다. */
function parseBody(body: string): Grant | null {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!isRecord(value) || Object.keys(value).length !== 3) return null;
  const { v, exam, exp } = value;
  if (v !== VERSION || typeof exam !== "string" || typeof exp !== "number" || !Number.isFinite(exp)) return null;
  return { examId: exam, expiresAt: exp };
}

/**
 * 쿠키 값에서 이용권을 읽는다. 기한이 지난 것도 그대로 낸다(기한은 `canOpen`이 본다).
 * 열쇠가 없거나 32바이트보다 짧을 때, 쿠키가 없거나 깨졌을 때, 서명이 다를 때는 빈 배열이다. 던지지 않는다.
 */
export function grantsFromPass(pass: string | undefined, secret: string | undefined): readonly Grant[] {
  if (!isUsableSecret(secret)) return [];
  if (pass === undefined || pass.length > MAX_PASS_LENGTH) return [];
  const parts = pass.split(".");
  if (parts.length !== 2) return [];
  const [body, signature] = parts;
  // 서명을 확인하기 전에는 내용을 풀지 않는다.
  if (!sameText(signature, signatureOf(body, secret))) return [];
  const grant = parseBody(body);
  return grant === null ? [] : [grant];
}

/** 이용권 한 장을 쿠키 값으로 적는다. 열쇠가 32바이트보다 짧으면 던진다(그 값은 어차피 읽히지 않는다). */
export function signPass(grant: Grant, secret: string): string {
  if (!isUsableSecret(secret)) throw new Error(`서명할 열쇠는 ${MIN_SECRET_BYTES}바이트 이상이어야 합니다`);
  const content = JSON.stringify({ v: VERSION, exam: grant.examId, exp: grant.expiresAt });
  const body = Buffer.from(content, "utf8").toString("base64url");
  return `${body}.${signatureOf(body, secret)}`;
}

/**
 * 이 회차를 열어도 되는가. 무료 회차는 늘 열린다.
 * 잠긴 회차는 열린 회차 목록에 있고, 그 종목의 이용권이 있고, 지금이 기한보다 앞일 때만 열린다.
 */
export function canOpen(
  round: Pick<PublicRound, "examId" | "year" | "free">,
  grants: readonly Grant[],
  now: number,
): boolean {
  if (round.free) return true;
  const listed = OPEN_ROUNDS.some(({ examId, years }) => examId === round.examId && years.includes(round.year));
  return listed && grants.some((grant) => grant.examId === round.examId && now < grant.expiresAt);
}
