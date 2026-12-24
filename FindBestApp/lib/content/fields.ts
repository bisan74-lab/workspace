import type { ContentError } from "./types.ts";

// 정답 파일(./answers.ts)과 종목 정의(./exam-definition.ts)의 검증기가 같이 쓰는 낱낱의 검사.
// 메시지의 말은 교시 파일의 검증기(./validate.ts)와 같게 맞췄다. 그쪽의 같은 도우미는 내보내지 않는
// 모듈 안 함수라서(문항 번호 머리말 `40번: `을 붙이는 일이 섞여 있다) 여기에 따로 둔다.

export type Rec = Record<string, unknown>;

/** 파일의 맨 위 값 자체가 어긋났을 때의 path. */
export const ROOT_PATH = "(맨 위)";

export const MISSING = "필요한 키가 없습니다";
export const UNKNOWN = "모르는 키입니다";

export function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function has(obj: Rec, name: string): boolean {
  return Object.hasOwn(obj, name);
}

export function key(path: string, name: string): string {
  return path === "" ? name : `${path}.${name}`;
}

export function at(path: string, index: number): string {
  return `${path}[${index}]`;
}

/** 메시지에 넣을 값의 짧은 모습. */
export function show(value: unknown): string {
  const json = JSON.stringify(value);
  if (json === undefined) return String(value);
  const chars = Array.from(json);
  return chars.length > 40 ? `${chars.slice(0, 40).join("")}…` : json;
}

export type Report = (path: string, message: string) => void;

/** 어긋난 곳을 `errors`에 모으는 함수를 만든다. 빈 path는 `(맨 위)`로 적는다. */
export function reporter(errors: ContentError[]): Report {
  return (path, message) => {
    errors.push({ path: path === "" ? ROOT_PATH : path, message });
  };
}

/** 객체인지, 필요한 키가 다 있는지, 모르는 키가 없는지 본다. 객체가 아니면 null. */
export function expectObject(
  report: Report,
  value: unknown,
  path: string,
  required: readonly string[],
  optional: readonly string[] = [],
): Rec | null {
  if (!isRecord(value)) {
    report(path, `객체여야 합니다(지금 ${show(value)})`);
    return null;
  }
  for (const name of required) {
    if (!has(value, name)) report(key(path, name), MISSING);
  }
  for (const name of Object.keys(value)) {
    if (!required.includes(name) && !optional.includes(name)) report(key(path, name), UNKNOWN);
  }
  return value;
}

// 아래 read…/check… 함수는 키가 없으면 아무것도 하지 않는다(없다는 오류는 expectObject가 이미 냈다).

export function readInt(
  report: Report,
  obj: Rec,
  path: string,
  name: string,
  min: number,
): number | undefined {
  if (!has(obj, name)) return undefined;
  const value = obj[name];
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min) {
    report(key(path, name), `${min} 이상 정수여야 합니다(지금 ${show(value)})`);
    return undefined;
  }
  return value;
}

export function readName(report: Report, obj: Rec, path: string, name: string): string | undefined {
  if (!has(obj, name)) return undefined;
  const value = obj[name];
  if (typeof value !== "string" || value === "") {
    report(key(path, name), `비어 있지 않은 문자열이어야 합니다(지금 ${show(value)})`);
    return undefined;
  }
  return value;
}

export function checkOneOf(
  report: Report,
  obj: Rec,
  path: string,
  name: string,
  allowed: readonly (string | number | null)[],
): void {
  if (!has(obj, name)) return;
  const value = obj[name];
  if (!allowed.some((candidate) => candidate === value)) {
    const list = allowed.map((candidate) => JSON.stringify(candidate)).join(", ");
    const tail = allowed.length > 1 ? " 가운데 하나여야 합니다" : "이어야 합니다";
    report(key(path, name), `${list}${tail}(지금 ${show(value)})`);
  }
}

/** `1차 1교시`. 오류 줄과 견주기 줄에서 교시를 부르는 이름이다. */
export function periodLabel(stage: number, period: number): string {
  return `${stage}차 ${period}교시`;
}

/** 두 JSON 값이 같은지(객체의 키 순서는 보지 않는다). */
export function sameJson(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, i) => sameJson(item, b[i]));
  }
  if (isRecord(a) && isRecord(b)) {
    const keysA = Object.keys(a);
    if (keysA.length !== Object.keys(b).length) return false;
    return keysA.every((name) => has(b, name) && sameJson(a[name], b[name]));
  }
  return a === b;
}
