import {
  at,
  checkOneOf,
  expectObject,
  has,
  isRecord,
  key,
  periodLabel,
  readInt,
  readName,
  type Rec,
  type Report,
  reporter,
  show,
} from "./fields.ts";
import type {
  ContentError,
  ExamDefinition,
  ExamDefinitionResult,
  ExamSessionDefinition,
} from "./types.ts";

// 종목 정의(`content/exams/<종목>/exam.json`)의 검증기(C-2c).
// 종목에 딸린 값을 담는다: 교시 구성, 교시별 문항 수와 시험 시간, 합격 기준, 그 값을 확인한 곳.
// 시험 시간과 합격 기준은 문제지에 없는 값이라 교시 파일에 넣지 않는다(docs/facts.md "시험 시간").
// 출처 표시에 적는 종목의 값(`attribution`)과 한 차수만 싣는 종목이라는 표시(`onlyStage`)도 담는다(S-6).
// 교시 구성이 다른 해는 `byYear`에 적고, 어느 해에 어느 구성을 쓰는지는 `sessionPlanOf`만 정한다(C-2j).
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

function checkSessions(report: Report, value: unknown, path: string): void {
  if (!Array.isArray(value) || value.length === 0) {
    report(path, `교시가 1개 이상인 배열이어야 합니다(지금 ${show(value)})`);
    return;
  }
  const seen = new Map<string, number>();
  value.forEach((item: unknown, i) => {
    const itemPath = at(path, i);
    const session = expectObject(report, item, itemPath, ["stage", "period", "minutes", "questionCount"]);
    if (session === null) return;
    const stage = readInt(report, session, itemPath, "stage", 1);
    const period = readInt(report, session, itemPath, "period", 1);
    readInt(report, session, itemPath, "minutes", 1);
    readInt(report, session, itemPath, "questionCount", 1);
    if (stage === undefined || period === undefined) return;
    const id = `${stage}-${period}`;
    const earlier = seen.get(id);
    if (earlier === undefined) {
      seen.set(id, i);
    } else {
      report(
        itemPath,
        `같은 교시가 앞에 있습니다(${periodLabel(stage, period)}, ${at(path, earlier)}). 교시마다 하나만 적습니다`,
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

function checkSource(report: Report, value: unknown, path: string): void {
  const source = expectObject(report, value, path, ["url", "checkedOn", "appliesTo"]);
  if (source === null) return;
  if (has(source, "url") && !isHttpUrl(source.url)) {
    report(key(path, "url"), `http:// 또는 https://로 시작하고 공백이 없는 주소여야 합니다(지금 ${show(source.url)})`);
  }
  if (has(source, "checkedOn") && !isDate(source.checkedOn)) {
    report(key(path, "checkedOn"), `YYYY-MM-DD 꼴의 날짜여야 합니다(지금 ${show(source.checkedOn)})`);
  }
  readName(report, source, path, "appliesTo");
}

/** 맨 위의 `sessions`와 `byYear`의 `sessions`. 배열이 아닌 것은 뺀다(그 오류는 다른 검사가 낸다). */
function sessionLists(root: Rec): { path: string; sessions: unknown[] }[] {
  const byYear: unknown[] = Array.isArray(root.byYear) ? root.byYear : [];
  return [
    { path: "sessions", sessions: root.sessions },
    ...byYear.map((item, i) => ({
      path: key(at("byYear", i), "sessions"),
      sessions: isRecord(item) ? item.sessions : undefined,
    })),
  ].flatMap(({ path, sessions }) => (Array.isArray(sessions) ? [{ path, sessions }] : []));
}

function checkAttribution(report: Report, root: Rec): void {
  const attribution = expectObject(report, root.attribution, "attribution", ["author", "archive"], ["stageNotes"]);
  if (attribution === null) return;
  readName(report, attribution, "attribution", "author");
  readName(report, attribution, "attribution", "archive");
  if (!has(attribution, "stageNotes")) return;
  const path = key("attribution", "stageNotes");
  const notes = attribution.stageNotes;
  if (!isRecord(notes)) {
    report(path, `객체여야 합니다(지금 ${show(notes)})`);
    return;
  }
  const stages = sessionLists(root).flatMap(({ sessions }) => sessions.map((session) => isRecord(session) && String(session.stage)));
  for (const name of Object.keys(notes)) {
    if (!stages.includes(name)) {
      report(key(path, name), "키는 이 종목의 교시에 있는 차수여야 합니다(예: 2)");
    } else readName(report, notes, path, name);
  }
}

/** `onlyStage`를 적은 종목의 교시는 모두 그 차수다. */
function checkOnlyStage(report: Report, root: Rec): void {
  const only = readInt(report, root, "", "onlyStage", 1);
  if (only === undefined) return;
  for (const { path, sessions } of sessionLists(root)) {
    sessions.forEach((session, i) => {
      if (!isRecord(session) || !Number.isSafeInteger(session.stage) || session.stage === only) return;
      report(key(at(path, i), "stage"), `onlyStage(${only})와 같은 차수여야 합니다(지금 ${show(session.stage)})`);
    });
  }
}

/** 네 자리 연도. 폴더 이름의 연도와 견주는 값이라 자릿수가 다르면 잘못 적은 것이다. */
function readYear(report: Report, obj: Rec, path: string, name: string): number | undefined {
  const year = readInt(report, obj, path, name, 1000);
  if (year === undefined || year <= 9999) return year;
  report(key(path, name), `네 자리 연도여야 합니다(지금 ${year})`);
  return undefined;
}

/** `periodNames`는 `false`만 되고, 한 차수에 교시가 둘 이상이면 쓰지 못한다(이름이 같아진다). */
function checkPeriodNames(report: Report, item: Rec, path: string): void {
  if (!has(item, "periodNames")) return;
  if (item.periodNames !== false) {
    report(
      key(path, "periodNames"),
      `false여야 합니다(지금 ${show(item.periodNames)}). 교시 이름을 쓰는 해에는 이 키를 적지 않습니다`,
    );
    return;
  }
  if (!Array.isArray(item.sessions)) return;
  const periods = new Map<unknown, Set<unknown>>();
  for (const session of item.sessions as unknown[]) {
    if (!isRecord(session)) continue;
    periods.set(session.stage, (periods.get(session.stage) ?? new Set()).add(session.period));
  }
  for (const [stage, found] of periods) {
    if (found.size < 2) continue;
    report(
      key(path, "periodNames"),
      `한 차수에 교시가 둘 이상이면 false로 적지 못합니다(${show(stage)}차에 교시 ${found.size}개)`,
    );
  }
}

function checkByYear(report: Report, value: unknown): void {
  if (!Array.isArray(value) || value.length === 0) {
    report("byYear", `항목이 1개 이상인 배열이어야 합니다(지금 ${show(value)}). 다른 해가 없으면 이 키를 적지 않습니다`);
    return;
  }
  const ranges: { path: string; from: number; to: number }[] = [];
  value.forEach((entry: unknown, i) => {
    const path = at("byYear", i);
    const item = expectObject(report, entry, path, ["from", "to", "sessions", "source"], ["periodNames"]);
    if (item === null) return;
    if (has(item, "sessions")) checkSessions(report, item.sessions, key(path, "sessions"));
    if (has(item, "source")) checkSource(report, item.source, key(path, "source"));
    checkPeriodNames(report, item, path);
    const from = readYear(report, item, path, "from");
    const to = readYear(report, item, path, "to");
    if (from === undefined || to === undefined) return;
    if (from > to) {
      report(path, `from(${from})이 to(${to})보다 큽니다`);
      return;
    }
    const earlier = ranges.find((range) => from <= range.to && range.from <= to);
    if (earlier !== undefined) {
      report(path, `연도가 앞의 항목과 겹칩니다(${from}~${to}, ${earlier.path}의 ${earlier.from}~${earlier.to})`);
    }
    ranges.push({ path, from, to });
  });
}

/**
 * 종목 정의를 검증한다. 맞으면 `ExamDefinition`으로 좁혀 돌려주고, 어긋나면 어긋난 곳을 모두 돌려준다.
 * path는 `sessions[1].minutes`, `passing.subjectMin`처럼 키는 점, 배열 자리는 대괄호로 잇는다.
 */
export function validateExamDefinition(data: unknown): ExamDefinitionResult {
  const errors: ContentError[] = [];
  const report = reporter(errors);

  const root = expectObject(
    report,
    data,
    "",
    ["kind", "schemaVersion", "id", "name", "publisher", "attribution", "sessions", "passing", "source"],
    ["byYear", "onlyStage"],
  );
  if (root === null) return { ok: false, errors };

  checkOneOf(report, root, "", "kind", ["exam"]);
  checkOneOf(report, root, "", "schemaVersion", [1]);
  if (has(root, "id") && (typeof root.id !== "string" || !EXAM_ID.test(root.id))) {
    report("id", `영문 소문자로 시작하는 소문자·숫자·붙임표여야 합니다(지금 ${show(root.id)})`);
  }
  readName(report, root, "", "name");
  readName(report, root, "", "publisher");
  if (has(root, "attribution")) checkAttribution(report, root);
  checkOnlyStage(report, root);
  if (has(root, "sessions")) checkSessions(report, root.sessions, "sessions");
  if (has(root, "byYear")) checkByYear(report, root.byYear);
  if (has(root, "passing")) checkPassing(report, root.passing);
  if (has(root, "source")) checkSource(report, root.source, "source");

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: data as ExamDefinition };
}

/** 한 해의 교시 구성. */
export interface SessionPlan {
  /** 종목 정의에서 이 구성이 적힌 자리(`sessions`, `byYear[0].sessions`). 오류 줄이 가리킨다. */
  path: string;
  sessions: readonly ExamSessionDefinition[];
  /** 그 해에 교시 이름을 쓰지 않을 때만 있다. */
  periodNames?: false;
}

/** 그 해의 교시 구성을 고른다: `byYear`에 그 해가 든 항목이 있으면 그것, 없으면 맨 위의 `sessions`. */
export function sessionPlanOf(definition: ExamDefinition, year: number): SessionPlan {
  const ranges = definition.byYear ?? [];
  const index = ranges.findIndex(({ from, to }) => from <= year && year <= to);
  if (index === -1) return { path: "sessions", sessions: definition.sessions };
  const { sessions, periodNames } = ranges[index];
  const path = key(at("byYear", index), "sessions");
  return periodNames === false ? { path, sessions, periodNames } : { path, sessions };
}
