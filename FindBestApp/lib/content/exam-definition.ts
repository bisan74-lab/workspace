import {
  at,
  checkOneOf,
  expectObject,
  has,
  key,
  periodLabel,
  readInt,
  readName,
  type Rec,
  type Report,
  reporter,
  show,
} from "./fields.ts";
import type { ContentError, ExamDefinition, ExamDefinitionResult } from "./types.ts";

// 종목 정의(`content/exams/<종목>/exam.json`)의 검증기(C-2c).
// 종목에 딸린 값을 담는다: 교시 구성, 교시별 문항 수와 시험 시간, 합격 기준, 그 값을 확인한 곳.
// 시험 시간과 합격 기준은 문제지에 없는 값이라 교시 파일에 넣지 않는다(docs/facts.md "시험 시간").
// 합격 판정을 차수별로 묶는 방법(1차 2과목 / 2차 3과목)은 담지 않는다(확인된 것이 "1차·2차 같음"까지다).
// 형식을 풀어 쓴 글은 docs/content-format.md "종목 정의"다. 이 모듈은 파일을 읽지 않는다.

const EXAM_ID = /^[a-z][a-z0-9-]*$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD`이고 달력에 있는 날인지. */
function isDate(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const match = DATE.exec(value);
  if (match === null) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isHttpUrl(value: unknown): boolean {
  return typeof value === "string" && /^https?:\/\/\S+$/.test(value);
}

function checkSessions(report: Report, value: unknown): void {
  if (!Array.isArray(value) || value.length === 0) {
    report("sessions", `교시가 1개 이상인 배열이어야 합니다(지금 ${show(value)})`);
    return;
  }
  const seen = new Map<string, number>();
  value.forEach((item: unknown, i) => {
    const path = at("sessions", i);
    const session = expectObject(report, item, path, ["stage", "period", "minutes", "questionCount"]);
    if (session === null) return;
    const stage = readInt(report, session, path, "stage", 1);
    const period = readInt(report, session, path, "period", 1);
    readInt(report, session, path, "minutes", 1);
    readInt(report, session, path, "questionCount", 1);
    if (stage === undefined || period === undefined) return;
    const id = `${stage}-${period}`;
    const earlier = seen.get(id);
    if (earlier === undefined) {
      seen.set(id, i);
    } else {
      report(
        path,
        `같은 교시가 앞에 있습니다(${periodLabel(stage, period)}, ${at("sessions", earlier)}). 교시마다 하나만 적습니다`,
      );
    }
  });
}

/** 0 ~ 만점 안의 수인지 본다. 만점을 알 수 없으면 0 이상인지만 본다. */
function checkScore(report: Report, obj: Rec, name: string, full: number | undefined): void {
  if (!has(obj, name)) return;
  const value = obj[name];
  const range = full === undefined ? "0 이상의 수" : `0 ~ ${full}(subjectFullScore) 안의 수`;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    (full !== undefined && value > full)
  ) {
    report(key("passing", name), `${range}여야 합니다(지금 ${show(value)})`);
  }
}

function checkPassing(report: Report, value: unknown): void {
  const passing = expectObject(report, value, "passing", ["subjectFullScore", "subjectMin", "averageMin"]);
  if (passing === null) return;
  const full = readInt(report, passing, "passing", "subjectFullScore", 1);
  checkScore(report, passing, "subjectMin", full);
  checkScore(report, passing, "averageMin", full);
}

function checkSource(report: Report, value: unknown): void {
  const source = expectObject(report, value, "source", ["url", "checkedOn", "appliesTo"]);
  if (source === null) return;
  if (has(source, "url") && !isHttpUrl(source.url)) {
    report("source.url", `http:// 또는 https://로 시작하고 공백이 없는 주소여야 합니다(지금 ${show(source.url)})`);
  }
  if (has(source, "checkedOn") && !isDate(source.checkedOn)) {
    report("source.checkedOn", `YYYY-MM-DD 꼴의 날짜여야 합니다(지금 ${show(source.checkedOn)})`);
  }
  readName(report, source, "source", "appliesTo");
}

/**
 * 종목 정의를 검증한다. 맞으면 `ExamDefinition`으로 좁혀 돌려주고, 어긋나면 어긋난 곳을 모두 돌려준다.
 * path는 `sessions[1].minutes`, `passing.subjectMin`처럼 키는 점, 배열 자리는 대괄호로 잇는다.
 */
export function validateExamDefinition(data: unknown): ExamDefinitionResult {
  const errors: ContentError[] = [];
  const report = reporter(errors);

  const root = expectObject(report, data, "", [
    "kind",
    "schemaVersion",
    "id",
    "name",
    "publisher",
    "sessions",
    "passing",
    "source",
  ]);
  if (root === null) return { ok: false, errors };

  checkOneOf(report, root, "", "kind", ["exam"]);
  checkOneOf(report, root, "", "schemaVersion", [1]);
  if (has(root, "id") && (typeof root.id !== "string" || !EXAM_ID.test(root.id))) {
    report("id", `영문 소문자로 시작하는 소문자·숫자·붙임표여야 합니다(지금 ${show(root.id)})`);
  }
  readName(report, root, "", "name");
  readName(report, root, "", "publisher");
  if (has(root, "sessions")) checkSessions(report, root.sessions);
  if (has(root, "passing")) checkPassing(report, root.passing);
  if (has(root, "source")) checkSource(report, root.source);

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: data as ExamDefinition };
}
