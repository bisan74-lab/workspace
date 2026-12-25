import { differingExamKeys } from "./answers.ts";
import { sessionPlanOf } from "./exam-definition.ts";
import { at, periodLabel, show } from "./fields.ts";
import type { AnswersFile, ExamDefinition, SessionFile } from "./types.ts";

// 회차 폴더(`content/exams/`)의 교차 검사(C-2c). 파일 하나만 봐서는 알 수 없는 것을 본다:
// 파일이 제자리에 있는지, 자리(종목·연도·차수·교시)와 파일 안의 값이 같은지,
// 교시 파일·정답 파일이 종목 정의와 맞는지, 정답 파일이 같은 폴더의 교시 파일과 맞는지.
//
//   <종목>/exam.json                   종목 정의 (kind: "exam")
//   <종목>/<연도>/<차수>-<교시>.json    교시 파일 (kind: "session")
//   <종목>/<연도>/answers.json         정답 파일 (kind: "answers")
//
// (가) 종목 폴더에 교시 파일이나 정답 파일이 있으면 exam.json이 있어야 하고 그 `id`가 폴더 이름과 같다.
// (나) 교시 파일: `exam.id`·`exam.year`·`session.stage`·`session.period`가 자리와 같다.
//      `exam.name`·`exam.publisher`가 종목 정의와 같다. 그 교시가 종목 정의의 그 해 교시 구성에 있고
//      마지막 과목의 `to`가 그 `questionCount`와 같다.
// (다) 정답 파일: `exam`이 같은 폴더 교시 파일들의 `exam`과 같다(자리·종목 정의와도 같다).
//      `sessions`의 교시 집합이 종목 정의와 같고 교시마다 정답 수가 `questionCount`와 같다.
//      같은 폴더에 그 교시의 파일이 있으면 `form`이 같다.
// "그 해 교시 구성"은 `sessionPlanOf`가 고른다(`byYear`에 든 해면 그것, 아니면 맨 위의 `sessions`).
// (라) 정답 파일이 없는 연도 폴더, 교시 파일이 일부만 있는 연도 폴더는 오류가 아니다(옮기는 중).
//      조용히 넘기지는 않고 알림으로 낸다.
//
// 형식 검사를 통과하지 못한 파일은 여기서 더 보지 않는다(그 오류는 파일 검사가 이미 냈다).
// 이 모듈은 파일을 읽지 않는다. 폴더를 읽어 이 함수에 주는 일은 scripts/content-files.ts의 `checkExamsDir`이 한다.

export type ContentKind = "session" | "answers" | "exam";

export const CONTENT_KINDS: readonly ContentKind[] = ["session", "answers", "exam"];

/** 종목 정의의 파일 이름. */
export const EXAM_FILE_NAME = "exam.json";
/** 정답 파일의 파일 이름. */
export const ANSWERS_FILE_NAME = "answers.json";

/**
 * 파일 하나를 형식 검사한 결과.
 * `kind`는 파일에 적힌 값이고(세 값 가운데 하나가 아니거나 읽지 못했으면 null),
 * `value`는 그 종류의 형식 검사를 통과한 값이다(통과하지 못했으면 null).
 */
export type CheckedContent =
  | { kind: "session"; value: SessionFile | null }
  | { kind: "answers"; value: AnswersFile | null }
  | { kind: "exam"; value: ExamDefinition | null }
  | { kind: null; value: null };

/** 회차 폴더 아래의 `.json` 파일 하나. */
export type FolderEntry = {
  /** 회차 폴더에서 본 경로의 마디: `["gongin", "2026", "1-1.json"]`. */
  segments: string[];
} & CheckedContent;

/** 어긋난 곳 하나. `segments`는 그 줄이 가리키는 파일이다(없는 종목 정의를 가리킬 때도 있다). */
export interface FolderProblem {
  segments: string[];
  path: string;
  message: string;
}

/** 오류는 아니지만 알릴 것 하나. `segments`는 연도 폴더다. */
export interface FolderNotice {
  segments: string[];
  message: string;
}

export interface FolderCheck {
  problems: FolderProblem[];
  notices: FolderNotice[];
}

/** 파일의 자리 자체가 어긋났을 때의 path. */
export const PLACE_PATH = "(자리)";
/** 있어야 할 파일이 없을 때의 path(파일을 읽지 못했을 때와 같다). */
export const FILE_PATH = "(파일)";

const YEAR = /^[1-9]\d{3}$/;
const SESSION_NAME = /^([1-9]\d*)-([1-9]\d*)\.json$/;

interface SessionPlace {
  year: number;
  stage: number;
  period: number;
}

/** `["gongin", "2026", "2-1.json"]` → 2026년 2차 1교시. 교시 파일의 자리가 아니면 null. */
function sessionPlace(segments: readonly string[]): SessionPlace | null {
  if (segments.length !== 3 || !YEAR.test(segments[1])) return null;
  const match = SESSION_NAME.exec(segments[2]);
  if (match === null) return null;
  return { year: Number(segments[1]), stage: Number(match[1]), period: Number(match[2]) };
}

/** `["gongin", "2026", "answers.json"]` → 2026. 정답 파일의 자리가 아니면 null. */
function answersYear(segments: readonly string[]): number | null {
  if (segments.length !== 3 || !YEAR.test(segments[1]) || segments[2] !== ANSWERS_FILE_NAME) {
    return null;
  }
  return Number(segments[1]);
}

interface PlacedSession {
  entry: FolderEntry;
  place: SessionPlace;
  /** 형식 검사를 통과했으면 그 값. */
  value: SessionFile | null;
}

interface PlacedAnswers {
  entry: FolderEntry;
  year: number;
  value: AnswersFile | null;
}

interface YearFolder {
  year: number;
  sessions: PlacedSession[];
  answers: PlacedAnswers | null;
}

const DEFINITION = `종목 정의(${EXAM_FILE_NAME})`;

/** 종목 폴더 하나를 본다. `id`는 폴더 이름, `files`는 그 아래의 파일들이다. */
function checkSubjectFolder(id: string, files: readonly FolderEntry[], out: FolderCheck): void {
  const problem = (segments: string[], path: string, message: string) => {
    out.problems.push({ segments, path, message });
  };
  const shown = (entry: FolderEntry) => entry.segments.join("/");

  const definitionEntry = files.find(
    (entry) => entry.segments.length === 2 && entry.segments[1] === EXAM_FILE_NAME,
  );

  // 자리: 종류마다 정해진 자리에 있는지.
  const years = new Map<number, YearFolder>();
  const yearFolder = (year: number): YearFolder => {
    const found = years.get(year);
    if (found !== undefined) return found;
    const made: YearFolder = { year, sessions: [], answers: null };
    years.set(year, made);
    return made;
  };
  for (const entry of files) {
    if (entry.kind === "exam") {
      if (entry !== definitionEntry) {
        problem(
          entry.segments,
          PLACE_PATH,
          `종목 정의의 자리는 <종목>/${EXAM_FILE_NAME}입니다(지금 ${shown(entry)})`,
        );
      }
    } else if (entry.kind === "session") {
      const place = sessionPlace(entry.segments);
      if (place === null) {
        problem(
          entry.segments,
          PLACE_PATH,
          `교시 파일의 자리는 <종목>/<연도>/<차수>-<교시>.json입니다(지금 ${shown(entry)})`,
        );
      } else {
        yearFolder(place.year).sessions.push({ entry, place, value: entry.value });
      }
    } else if (entry.kind === "answers") {
      const year = answersYear(entry.segments);
      if (year === null) {
        problem(
          entry.segments,
          PLACE_PATH,
          `정답 파일의 자리는 <종목>/<연도>/${ANSWERS_FILE_NAME}입니다(지금 ${shown(entry)})`,
        );
      } else {
        yearFolder(year).answers = { entry, year, value: entry.value };
      }
    }
  }

  // (가) 종목 정의.
  let definition: ExamDefinition | null = null;
  if (definitionEntry === undefined) {
    const count = files.filter((entry) => entry.kind === "session" || entry.kind === "answers").length;
    if (count > 0) {
      problem(
        [id, EXAM_FILE_NAME],
        FILE_PATH,
        `종목 정의가 없습니다. 이 종목 폴더에 교시 파일이나 정답 파일이 있으면(지금 ${count}개) ${EXAM_FILE_NAME}이 있어야 합니다`,
      );
    }
  } else if (definitionEntry.kind === "exam" && definitionEntry.value !== null) {
    definition = definitionEntry.value;
    if (definition.id !== id) {
      problem(
        definitionEntry.segments,
        "id",
        `종목 폴더 이름(${id})과 같아야 합니다(지금 ${show(definition.id)})`,
      );
    }
  }

  /** `exam.id`·`exam.year`는 자리와, `exam.name`·`exam.publisher`는 종목 정의와 같아야 한다. */
  const checkExam = (entry: FolderEntry, exam: SessionFile["exam"], year: number) => {
    if (exam.id !== id) {
      problem(entry.segments, "exam.id", `종목 폴더 이름(${id})과 같아야 합니다(지금 ${show(exam.id)})`);
    }
    if (exam.year !== year) {
      problem(entry.segments, "exam.year", `연도 폴더 이름(${year})과 같아야 합니다(지금 ${exam.year})`);
    }
    if (definition === null) return;
    for (const name of ["name", "publisher"] as const) {
      if (exam[name] !== definition[name]) {
        problem(
          entry.segments,
          `exam.${name}`,
          `${DEFINITION}에 적힌 값(${show(definition[name])})과 같아야 합니다(지금 ${show(exam[name])})`,
        );
      }
    }
  };

  for (const folder of Array.from(years.values()).sort((a, b) => a.year - b.year)) {
    const plan = definition === null ? null : sessionPlanOf(definition, folder.year);
    const defined = (stage: number, period: number) =>
      plan?.sessions.find((session) => session.stage === stage && session.period === period);

    // (나) 교시 파일.
    for (const { entry, place, value } of folder.sessions) {
      if (value === null) continue;
      checkExam(entry, value.exam, place.year);
      const name = entry.segments[2];
      if (value.session.stage !== place.stage) {
        problem(
          entry.segments,
          "session.stage",
          `파일 이름(${name})의 차수(${place.stage})와 같아야 합니다(지금 ${value.session.stage})`,
        );
      }
      if (value.session.period !== place.period) {
        problem(
          entry.segments,
          "session.period",
          `파일 이름(${name})의 교시(${place.period})와 같아야 합니다(지금 ${value.session.period})`,
        );
      }
      if (plan === null) continue;
      const { stage, period } = value.session;
      const session = defined(stage, period);
      if (session === undefined) {
        problem(
          entry.segments,
          "session",
          `${DEFINITION}의 ${plan.path}에 없는 교시입니다(${periodLabel(stage, period)})`,
        );
        continue;
      }
      const last = value.subjects.length - 1;
      if (value.subjects[last].to !== session.questionCount) {
        problem(
          entry.segments,
          `${at("subjects", last)}.to`,
          `마지막 과목의 to는 ${DEFINITION}에 적힌 ${periodLabel(stage, period)}의 questionCount(${session.questionCount})와 같아야 합니다(지금 ${value.subjects[last].to})`,
        );
      }
    }

    // (다) 정답 파일.
    const answers = folder.answers;
    if (answers !== null && answers.value !== null) {
      const { entry, value } = answers;
      checkExam(entry, value.exam, answers.year);
      for (const session of folder.sessions) {
        if (session.value === null) continue;
        const different = differingExamKeys(value.exam, session.value.exam);
        if (different.length > 0) {
          problem(
            entry.segments,
            "exam",
            `같은 폴더의 교시 파일 ${session.entry.segments[2]}의 exam과 같아야 합니다(다른 키: ${different.join(", ")})`,
          );
        }
      }
      value.sessions.forEach((session, i) => {
        const path = at("sessions", i);
        const label = periodLabel(session.stage, session.period);
        const sibling = folder.sessions.find(
          (candidate) =>
            candidate.value !== null &&
            candidate.value.session.stage === session.stage &&
            candidate.value.session.period === session.period,
        );
        if (sibling !== undefined && sibling.value !== null && sibling.value.session.form !== session.form) {
          problem(
            entry.segments,
            `${path}.form`,
            `${label}: 같은 폴더의 교시 파일 ${sibling.entry.segments[2]}의 session.form(${show(sibling.value.session.form)})과 같아야 합니다(지금 ${show(session.form)})`,
          );
        }
        if (plan === null) return;
        const wanted = defined(session.stage, session.period);
        if (wanted === undefined) {
          problem(entry.segments, path, `${DEFINITION}의 ${plan.path}에 없는 교시입니다(${label})`);
        } else if (session.answers.length !== wanted.questionCount) {
          problem(
            entry.segments,
            `${path}.answers`,
            `${label}: 정답 수는 ${DEFINITION}의 questionCount와 같은 ${wanted.questionCount}개여야 합니다(지금 ${session.answers.length}개)`,
          );
        }
      });
      if (plan !== null) {
        const missing = plan.sessions.filter(
          (wanted) =>
            !value.sessions.some(
              (session) => session.stage === wanted.stage && session.period === wanted.period,
            ),
        );
        if (missing.length > 0) {
          const list = missing.map((session) => periodLabel(session.stage, session.period)).join(", ");
          problem(entry.segments, "sessions", `${DEFINITION}의 교시 가운데 정답이 없는 것이 있습니다(${list})`);
        }
      }
    }

    // (라) 옮기는 중인 연도 폴더는 오류가 아니다. 무엇이 아직 없는지 알린다.
    if (plan !== null) {
      const parts: string[] = [];
      const absent = plan.sessions.filter(
        (wanted) =>
          !folder.sessions.some(
            ({ place }) => place.stage === wanted.stage && place.period === wanted.period,
          ),
      );
      if (absent.length > 0) {
        const list = absent.map((session) => periodLabel(session.stage, session.period)).join(", ");
        parts.push(`교시 파일이 없는 교시 ${list}`);
      }
      const partial = folder.sessions.filter(({ value }) => value !== null && !value.complete);
      if (partial.length > 0) {
        parts.push(`complete가 false인 교시 파일 ${partial.map(({ entry }) => entry.segments[2]).join(", ")}`);
      }
      if (answers === null) parts.push(`정답 파일(${ANSWERS_FILE_NAME}) 없음`);
      if (parts.length > 0) {
        out.notices.push({
          segments: [id, String(folder.year)],
          message: `옮기는 중인 회차입니다(${parts.join(". ")})`,
        });
      }
    }
  }
}

/** 회차 폴더 아래의 파일들을 교차 검사한다. `entries`는 그 폴더 아래의 모든 `.json`이다. */
export function checkExamsFolder(entries: readonly FolderEntry[]): FolderCheck {
  const out: FolderCheck = { problems: [], notices: [] };
  const subjects = new Map<string, FolderEntry[]>();
  for (const entry of entries) {
    if (entry.segments.length < 2) {
      if (entry.kind !== null) {
        out.problems.push({
          segments: entry.segments,
          path: PLACE_PATH,
          message: `회차 폴더 바로 아래에는 파일을 두지 않습니다. 종목 폴더(<종목>/) 아래에 둡니다(지금 ${entry.segments.join("/")})`,
        });
      }
      continue;
    }
    const id = entry.segments[0];
    subjects.set(id, [...(subjects.get(id) ?? []), entry]);
  }
  for (const id of Array.from(subjects.keys()).sort()) {
    checkSubjectFolder(id, subjects.get(id) ?? [], out);
  }
  return out;
}
