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
  type Report,
  reporter,
  sameJson,
  show,
} from "./fields.ts";
import type {
  Answer,
  AnswersFile,
  AnswersFileResult,
  AnswersSession,
  ContentError,
  Exam,
} from "./types.ts";
import { validateSessionFile } from "./validate.ts";

// 정답 파일(최종정답 PDF 하나 = 파일 하나)의 검증, 두 옮김 견주기, 합치기(C-2c).
// 형식을 풀어 쓴 글은 docs/content-format.md "정답 파일", 옮기는 순서는 docs/transcription.md "정답표 옮기기"다.
// 이 모듈은 파일을 읽지도 쓰지도 않는다. 명령은 scripts/content-check.ts, content-diff.ts, content-merge.ts다.
//
// 여기서 보는 것은 파일 하나 안에서 알 수 있는 것뿐이다. 교시의 구성과 교시별 정답 수(80·80·40)는
// 종목 정의와 견주어야 알 수 있으므로 폴더 교차 검사(./folder.ts)가 본다. 그래서 옮기는 중인 파일
// (교시가 일부만 있거나 정답이 덜 찬 파일)도 이 검사는 통과한다.

/** 보기 수. 정답은 1 ~ 이 값의 정수다(5지선다). */
const CHOICE_COUNT = 5;
const SHA256 = /^[0-9a-f]{64}$/;

// ── 검증 ──────────────────────────────────────────────────────────────

/**
 * `exam`을 교시 파일의 검증기로 본다. 정답 파일의 `exam`은 교시 파일의 `exam`과 같은 꼴이고,
 * 그 꼴의 원본은 ./validate.ts 한 곳이다(같은 검사를 여기에 다시 적으면 둘이 어긋날 수 있다).
 * 다른 자리는 모두 맞게 채운 교시 파일에 `exam`만 끼워 검증하고 `exam` 아래의 오류만 가져온다.
 */
function examErrors(exam: unknown): ContentError[] {
  const probe = {
    kind: "session",
    schemaVersion: 1,
    exam,
    session: { stage: 1, period: 1, form: null },
    source: { artlSeq: 1, download: "-", sha256: "0".repeat(64), pdf: "-", pageCount: 1 },
    method: "image",
    complete: false,
    subjects: [{ name: "-", from: 1, to: 1 }],
    questions: [],
  };
  const result = validateSessionFile(probe, { textRules: false });
  if (result.ok) return [];
  return result.errors.filter((error) => error.path === "exam" || error.path.startsWith("exam."));
}

function checkSource(report: Report, value: unknown): void {
  const source = expectObject(report, value, "source", ["artlSeq", "download", "sha256", "pageCount"]);
  if (source === null) return;
  readInt(report, source, "source", "artlSeq", 1);
  readName(report, source, "source", "download");
  if (has(source, "sha256") && (typeof source.sha256 !== "string" || !SHA256.test(source.sha256))) {
    report("source.sha256", `소문자 16진수 64자여야 합니다(지금 ${show(source.sha256)})`);
  }
  readInt(report, source, "source", "pageCount", 1);
}

/**
 * 정답 하나가 어긋났으면 까닭을, 맞으면 null을 돌려준다.
 * 1 ~ 5의 정수 1개 이상, 중복 없음, 오름차순이다. 어긋난 것이 여럿이어도 앞의 것 하나만 말한다.
 */
export function answerProblem(value: unknown): string | null {
  if (!Array.isArray(value)) {
    return `정답은 배열이어야 합니다(정답이 하나여도 [3]처럼 적습니다. 지금 ${show(value)})`;
  }
  if (value.length === 0) return "정답이 1개 이상 있어야 합니다(지금 [])";
  const items: unknown[] = value;
  const numbers = items.filter(
    (item): item is number =>
      typeof item === "number" && Number.isSafeInteger(item) && item >= 1 && item <= CHOICE_COUNT,
  );
  if (numbers.length !== items.length) {
    return `정답은 1 ~ ${CHOICE_COUNT}의 정수여야 합니다(지금 ${show(value)})`;
  }
  if (new Set(numbers).size !== numbers.length) {
    return `같은 정답을 두 번 적지 않습니다(지금 ${show(value)})`;
  }
  if (numbers.some((number, i) => i > 0 && number < numbers[i - 1])) {
    return `정답은 오름차순으로 적습니다(지금 ${show(value)})`;
  }
  return null;
}

function checkSessions(report: Report, value: unknown): void {
  if (!Array.isArray(value) || value.length === 0) {
    report("sessions", `교시가 1개 이상인 배열이어야 합니다(지금 ${show(value)})`);
    return;
  }
  // 앞에서 본 교시: `1-1` → 몇째 자리였는지.
  const seen = new Map<string, number>();
  value.forEach((item: unknown, i) => {
    const path = at("sessions", i);
    const session = expectObject(report, item, path, ["stage", "period", "form", "answers"]);
    if (session === null) return;
    const stage = readInt(report, session, path, "stage", 1);
    const period = readInt(report, session, path, "period", 1);
    checkOneOf(report, session, path, "form", ["A", "B", null]);

    if (stage !== undefined && period !== undefined) {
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
    }

    if (!has(session, "answers")) return;
    const answersPath = key(path, "answers");
    const answers = session.answers;
    if (!Array.isArray(answers)) {
      report(answersPath, `정답의 배열이어야 합니다(지금 ${show(answers)})`);
      return;
    }
    answers.forEach((answer: unknown, n) => {
      const problem = answerProblem(answer);
      if (problem !== null) report(at(answersPath, n), `${n + 1}번: ${problem}`);
    });
  });
}

/**
 * 정답 파일을 검증한다. 맞으면 `AnswersFile`로 좁혀 돌려주고, 어긋나면 어긋난 곳을 모두 돌려준다.
 * 정답에서 난 오류는 `sessions[0].answers[21]: 22번: …` 꼴이다(path의 자리 + 1이 문항 번호다).
 */
export function validateAnswersFile(data: unknown): AnswersFileResult {
  const errors: ContentError[] = [];
  const report = reporter(errors);

  const root = expectObject(
    report,
    data,
    "",
    ["kind", "schemaVersion", "exam", "source", "method", "verification", "sessions"],
    ["note"],
  );
  if (root === null) return { ok: false, errors };

  checkOneOf(report, root, "", "kind", ["answers"]);
  checkOneOf(report, root, "", "schemaVersion", [1]);
  if (has(root, "exam")) errors.push(...examErrors(root.exam));
  if (has(root, "source")) checkSource(report, root.source);
  checkOneOf(report, root, "", "method", ["image", "text"]);
  checkOneOf(report, root, "", "verification", ["none", "independent"]);
  if (has(root, "note") && typeof root.note !== "string") {
    report("note", `문자열이어야 합니다(지금 ${show(root.note)})`);
  }
  if (has(root, "sessions")) checkSessions(report, root.sessions);

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: data as AnswersFile };
}

// ── 두 옮김 견주기 ────────────────────────────────────────────────────
//
// 같은 정답표를 따로 옮긴 두 파일(A: 옮김, B: 그것을 보지 않고 따로 옮긴 재옮김)을 교시와 번호로 맞춰 견준다.
// 견주는 것: 교시의 구성, 교시마다 `form`, 정답의 개수, 번호마다 정답.
// 견주지 않는 것: `verification`, `note`, `source`, `method`(옮긴 글이 아니거나 상태 표시다).
// 번호를 맞춰 견준 정답이 하나도 없으면(`compared`가 0) 견준 것이 아니다. "불일치 0건"으로 읽지 않는다.

/** 불일치가 난 자리의 종류. `정답`은 번호 하나, 나머지는 교시 하나에 한 줄이다. */
export type AnswersDiffWhat = "정답" | "형별" | "정답 개수" | "교시";

export interface AnswersDiffEntry {
  stage: number;
  period: number;
  /** 문항 번호. 교시에 한 줄인 것(형별, 정답 개수, 교시)은 null. */
  number: number | null;
  what: AnswersDiffWhat;
  /** A의 값을 찍을 모습. */
  a: string;
  /** B의 값. */
  b: string;
}

export interface AnswersDiff {
  entries: AnswersDiffEntry[];
  /** 번호를 맞춰 견준 정답 수(두 파일에 다 있는 번호). 0이면 견주지 못한 것이다. */
  compared: number;
}

/** 두 파일이 같은 회차의 것인지 말할 때 쓰는 이름: `gongin 2026년 제37회`. */
export function answersLabel(file: { exam: Exam }): string {
  const { exam } = file;
  return `${exam.id} ${exam.year}년 제${exam.round}회`;
}

/** 정답을 찍을 모습: `[2, 4]`. */
export function formatAnswer(answer: Answer): string {
  return `[${answer.join(", ")}]`;
}

/** `exam`에서 값이 다른 키의 이름들. 같으면 빈 배열. */
export function differingExamKeys(a: Exam, b: Exam): string[] {
  const names = Array.from(new Set([...Object.keys(a), ...Object.keys(b)]));
  const left: Record<string, unknown> = { ...a };
  const right: Record<string, unknown> = { ...b };
  return names.filter((name) => !sameJson(left[name], right[name]));
}

function bySession(file: AnswersFile): Map<string, AnswersSession> {
  return new Map(file.sessions.map((session) => [`${session.stage}-${session.period}`, session]));
}

function inOrder(a: { stage: number; period: number }, b: { stage: number; period: number }): number {
  return a.stage - b.stage || a.period - b.period;
}

/** 두 정답 파일을 견준다. 두 파일은 `validateAnswersFile`을 통과한 것이어야 한다. */
export function diffAnswersFiles(a: AnswersFile, b: AnswersFile): AnswersDiff {
  const entries: AnswersDiffEntry[] = [];
  const sessionsA = bySession(a);
  const sessionsB = bySession(b);
  const all = [...a.sessions, ...b.sessions.filter((s) => !sessionsA.has(`${s.stage}-${s.period}`))]
    .map(({ stage, period }) => ({ stage, period }))
    .sort(inOrder);

  let compared = 0;
  for (const { stage, period } of all) {
    const sessionA = sessionsA.get(`${stage}-${period}`);
    const sessionB = sessionsB.get(`${stage}-${period}`);
    const push = (what: AnswersDiffWhat, number: number | null, valueA: string, valueB: string) => {
      entries.push({ stage, period, number, what, a: valueA, b: valueB });
    };
    if (sessionA === undefined || sessionB === undefined) {
      const side = (session: AnswersSession | undefined) =>
        session === undefined ? "없음" : `정답 ${session.answers.length}개`;
      push("교시", null, side(sessionA), side(sessionB));
      continue;
    }
    if (sessionA.form !== sessionB.form) {
      push("형별", null, JSON.stringify(sessionA.form), JSON.stringify(sessionB.form));
    }
    // 개수가 다르면 한 줄로 알리고, 두 쪽에 다 있는 번호까지만 견준다(뒤는 짝이 없다).
    if (sessionA.answers.length !== sessionB.answers.length) {
      push("정답 개수", null, `${sessionA.answers.length}개`, `${sessionB.answers.length}개`);
    }
    const common = Math.min(sessionA.answers.length, sessionB.answers.length);
    for (let i = 0; i < common; i += 1) {
      compared += 1;
      const answerA = sessionA.answers[i];
      const answerB = sessionB.answers[i];
      if (!sameJson(answerA, answerB)) {
        push("정답", i + 1, formatAnswer(answerA), formatAnswer(answerB));
      }
    }
  }
  return { entries, compared };
}

/** 불일치 하나를 찍을 줄: `1차 1교시 22번 정답: A [2, 4] / B [2]`. */
export function formatAnswersDiffEntry(entry: AnswersDiffEntry): string {
  const where = periodLabel(entry.stage, entry.period);
  if (entry.what === "교시") {
    return `${where}: 한쪽에만 있는 교시입니다(A ${entry.a} / B ${entry.b})`;
  }
  const number = entry.number === null ? "" : ` ${entry.number}번`;
  return `${where}${number} ${entry.what}: A ${entry.a} / B ${entry.b}`;
}

/** 마지막 줄: `불일치 N건, 정답 M개`. M은 번호를 맞춰 견준 정답 수다. */
export function formatAnswersDiffSummary(diff: AnswersDiff): string {
  return `불일치 ${diff.entries.length}건, 정답 ${diff.compared}개`;
}

/** 견준 정답이 하나도 없을 때(`compared`가 0) 마지막 줄 대신 찍을 한 줄. */
export function formatNoAnswersCompared(): string {
  return "견주지 못했습니다: 견준 정답이 없습니다. 두 파일에 같은 교시의 같은 번호가 하나도 없습니다";
}

// ── 합치기 ────────────────────────────────────────────────────────────
//
// 옮김(`answers-part.json`)과 재옮김(`answers-recheck.json`)이 둘 다 형식에 맞고, 같은 회차의 것이고,
// 견주어 불일치 0건이며 견준 정답이 1개 이상일 때만 합친다.
// 합친 파일의 `verification`은 `"independent"`다. 이 값은 누가 손으로 바꾸지 않고 여기서만 적는다
// (교시 파일의 ./merge.ts와 같은 약속이다). part에 적힌 값은 보지 않는다. `note`는 넣지 않는다.

/** 그 폴더의 옮김 파일 이름. */
export const ANSWERS_PART_NAME = "answers-part.json";
/** 그 폴더의 재옮김 파일 이름. 옮김 파일과 같은 폴더에 있다. */
export const ANSWERS_RECHECK_NAME = "answers-recheck.json";
/** 어긋난 것을 알리는 줄의 머리. 교시 묶음의 `p01-03` 자리에 온다. */
export const ANSWERS_BUNDLE = "answers";

export type AnswersMergeResult =
  | {
      ok: true;
      /** 합친 정답 파일. */
      file: AnswersFile;
      /** 파일에 쓸 글. 같은 입력이면 바이트까지 같다. */
      text: string;
      /** 정답 수(모든 교시의 합). */
      count: number;
    }
  | { ok: false; problems: string[] };

/** 정답 한 행에 놓는 정답 수. 정답표의 한 줄(번호·정답 쌍 5개)과 같게 해 눈으로 맞춰 보기 쉽게 한다. */
const ANSWERS_PER_ROW = 5;

function indented(value: unknown, by: string): string {
  return JSON.stringify(value, null, 2).replaceAll("\n", `\n${by}`);
}

/**
 * 정답 파일을 파일에 쓸 글로 바꾼다. 키는 정해진 순서이고 2칸 들여쓰기, 끝 줄바꿈 하나다.
 * 정답은 한 행에 5개씩 `[3], [1], [2, 4], …`로 적는다(하나씩 줄을 바꾸면 200개가 600줄이 된다).
 * 교시의 순서는 준 그대로 둔다.
 */
export function serializeAnswersFile(file: AnswersFile): string {
  const { exam, source } = file;
  const head: [string, unknown][] = [
    ["kind", file.kind],
    ["schemaVersion", file.schemaVersion],
    [
      "exam",
      { id: exam.id, name: exam.name, year: exam.year, round: exam.round, publisher: exam.publisher },
    ],
    [
      "source",
      {
        artlSeq: source.artlSeq,
        download: source.download,
        sha256: source.sha256,
        pageCount: source.pageCount,
      },
    ],
    ["method", file.method],
    ["verification", file.verification],
  ];
  if (file.note !== undefined) head.push(["note", file.note]);

  const lines = ["{"];
  for (const [name, value] of head) lines.push(`  ${JSON.stringify(name)}: ${indented(value, "  ")},`);
  lines.push('  "sessions": [');
  file.sessions.forEach((session, s) => {
    lines.push("    {");
    lines.push(`      "stage": ${session.stage},`);
    lines.push(`      "period": ${session.period},`);
    lines.push(`      "form": ${JSON.stringify(session.form)},`);
    if (session.answers.length === 0) {
      lines.push('      "answers": []');
    } else {
      lines.push('      "answers": [');
      for (let start = 0; start < session.answers.length; start += ANSWERS_PER_ROW) {
        const row = session.answers.slice(start, start + ANSWERS_PER_ROW).map(formatAnswer).join(", ");
        const last = start + ANSWERS_PER_ROW >= session.answers.length;
        lines.push(`        ${row}${last ? "" : ","}`);
      }
      lines.push("      ]");
    }
    lines.push(s === file.sessions.length - 1 ? "    }" : "    },");
  });
  lines.push("  ]", "}");
  return `${lines.join("\n")}\n`;
}

function sessionCounts(file: AnswersFile): string {
  return file.sessions
    .map((session) => `${periodLabel(session.stage, session.period)} ${session.answers.length}개`)
    .join(", ");
}

/** `part`와 `recheck`(파일을 JSON으로 푼 값)를 검사하고 합친다. 하나라도 어긋나면 합치지 않고 까닭을 모두 돌려준다. */
export function mergeAnswers(part: unknown, recheck: unknown): AnswersMergeResult {
  const problems: string[] = [];
  const checked = (side: "part" | "recheck", data: unknown): AnswersFile | null => {
    const result = validateAnswersFile(data);
    if (result.ok) return result.value;
    const first = result.errors[0];
    problems.push(
      `${side}가 정답 파일 형식에 어긋납니다(${result.errors.length}건. 첫 오류: ${first.path}: ${first.message}). npm run content:check로 봅니다`,
    );
    return null;
  };
  const a = checked("part", part);
  const b = checked("recheck", recheck);
  if (a === null || b === null) return { ok: false, problems };

  const different = differingExamKeys(a.exam, b.exam);
  if (different.length > 0) {
    problems.push(
      `part와 recheck의 exam이 다릅니다(다른 키: ${different.join(", ")}. part ${answersLabel(a)} / recheck ${answersLabel(b)})`,
    );
    return { ok: false, problems };
  }

  const diff = diffAnswersFiles(a, b);
  if (diff.compared === 0) {
    problems.push(`part(A)와 recheck(B)를 ${formatNoAnswersCompared()}`);
  }
  if (diff.entries.length > 0) {
    for (const entry of diff.entries) {
      problems.push(`part(A)와 recheck(B): ${formatAnswersDiffEntry(entry)}`);
    }
    problems.push(
      `part와 recheck가 같지 않습니다: ${formatAnswersDiffSummary(diff)}. npm run content:diff로 봅니다`,
    );
  }
  if (problems.length > 0) return { ok: false, problems };

  const file: AnswersFile = {
    kind: "answers",
    schemaVersion: 1,
    exam: a.exam,
    source: a.source,
    method: a.method,
    verification: "independent",
    sessions: [...a.sessions]
      .sort(inOrder)
      .map((session) => ({
        stage: session.stage,
        period: session.period,
        form: session.form,
        answers: session.answers.map((answer) => [...answer]),
      })),
  };
  const text = serializeAnswersFile(file);

  // 쓰기 전에 쓸 글을 다시 읽어 형식을 한 번 더 본다.
  const again = validateAnswersFile(JSON.parse(text));
  if (!again.ok) {
    for (const error of again.errors) problems.push(`합친 결과: ${error.path}: ${error.message}`);
    return { ok: false, problems };
  }
  return { ok: true, file: again.value, text, count: diff.compared };
}

/** 통과했을 때 찍을 줄: `answers: 통과(정답 200개: 1차 1교시 80개, …. part와 recheck 불일치 0건)`. */
export function formatMergedAnswers(result: Extract<AnswersMergeResult, { ok: true }>): string {
  return `${ANSWERS_BUNDLE}: 통과(정답 ${result.count}개: ${sessionCounts(result.file)}. part와 recheck 불일치 0건)`;
}

/** 마지막 줄: `합친 정답 파일: 교시 3개, 정답 200개, verification: independent`. */
export function formatAnswersMergeSummary(result: Extract<AnswersMergeResult, { ok: true }>): string {
  return `합친 정답 파일: 교시 ${result.file.sessions.length}개, 정답 ${result.count}개, verification: ${result.file.verification}`;
}

/**
 * 이미 있는 파일(`existing`: JSON으로 푼 값)을 합친 정답 파일로 덮어써도 되는지 본다. 되면 null, 안 되면 까닭.
 * 정답 파일이 아닌 것(교시 파일 등), 다른 회차의 것, 합친 결과에 없는 정답이 든 것은 덮어쓰지 않는다.
 */
export function answersOverwriteProblem(existing: unknown, merged: AnswersFile): string | null {
  if (!isRecord(existing) || existing.kind !== "answers") {
    const kind = isRecord(existing) ? show(existing.kind) : "알 수 없음";
    return `이미 있는 파일이 정답 파일이 아닙니다(kind: ${kind}). --out을 잘못 준 것이 아닌지 봅니다`;
  }
  if (!sameJson(existing.exam, merged.exam)) {
    return `이미 있는 파일의 exam이 합친 결과(${answersLabel(merged)})와 다릅니다. 다른 회차의 파일입니다`;
  }
  if (!Array.isArray(existing.sessions)) {
    return "이미 있는 파일의 sessions를 읽을 수 없어 어떤 정답이 들었는지 알 수 없습니다";
  }
  const mergedSessions = bySession(merged);
  const lost: string[] = [];
  for (const session of existing.sessions as unknown[]) {
    if (!isRecord(session) || !Array.isArray(session.answers)) {
      return "이미 있는 파일의 sessions를 읽을 수 없어 어떤 정답이 들었는지 알 수 없습니다";
    }
    const now = mergedSessions.get(`${String(session.stage)}-${String(session.period)}`);
    const had = session.answers.length;
    const kept = now?.answers.length ?? 0;
    if (had > kept) {
      lost.push(`${String(session.stage)}차 ${String(session.period)}교시 ${had}개 → ${kept}개`);
    }
  }
  if (lost.length > 0) {
    return `이미 있는 파일의 정답 가운데 합친 결과에 없는 것이 있습니다(${lost.join(", ")})`;
  }
  return null;
}
