import { statSync } from "node:fs";
import path from "node:path";
import { sessionPlanOf } from "../content/exam-definition.ts";
import { periodLabel } from "../content/fields.ts";
import { ANSWERS_FILE_NAME, type FolderEntry } from "../content/folder.ts";
import type { FigureImages } from "../content/figures.ts";
import type {
  AnswersFile,
  ExamAttribution,
  ExamDefinition,
  Passing,
  Question,
  SessionFile,
  Subject,
} from "../content/index.ts";
import { canOpen, type Grant } from "../entitlement.ts";
import { sessionSegment } from "./labels.ts";
import { folderSignature, readExamsFolder } from "./read-folder.ts";

// 콘텐츠 읽기 계층(W-1). 회차 폴더를 읽어 화면이 쓸 값만 낸다: 종목, 공개 회차, 교시(시험 시간·문항 수·과목), 무료 여부,
// 무료 회차의 문항(W-2a)과 정답(W-3a), 이용권으로 연 잠긴 회차의 문항과 정답(M-1c-2). 화면(app/)은 회차 폴더를 직접 읽지 않고 이 모듈만 부른다.
//
// 문항의 글과 정답을 내는 함수는 두 벌이다. 어느 쪽도 부르는 쪽을 믿지 않고 스스로 판정한 뒤에야 문항에 손을 댄다.
// - `findFree…`: 무료 회차의 것만 낸다(판정은 `findFreePlace`). 미리 만드는 쪽이 쓴다. 미리 만든 쪽은 HTML과 RSC 자료 두 벌로
//   나가므로 화면에서 가려서는 막지 못한다.
// - `findLocked…`: 잠긴 회차의 것만 낸다(판정은 `findLockedPlace`). 이용권 목록과 지금 시각을 꼭 받는다. 요청 때 그리는 쪽이 쓴다.
//   열 수 없는 회차와 없는 주소는 똑같이 null이다. 둘은 `findLockedAddress`가 가린다. 그 함수는 이용권도 문항도 보지 않는다.
//
// 읽는 폴더: 환경 변수 `CONTENT_EXAMS_DIR`가 있으면 그 폴더, 없으면 저장소의 회차 폴더.
// 쪽은 빌드 때 미리 만들어지므로 뜻이 있는 것은 빌드에 준 값이다.
//
// 공개 회차: 다 옮기고 독립 대조까지 끝난 회차만 화면에 낸다(`unpublishedReasons`가 빈 배열인 연도 폴더).
// 옮기는 중인 회차는 목록에도 주소에도 없다. 조용히 빼지는 않고 `알림:` 줄로 남기며 `unpublished`로도 낸다.
// 무료 회차: 종목마다 공개 회차 가운데 연도가 가장 큰 하나. 이용권으로 여는지는 `lib/entitlement.ts`의 `canOpen`이 정한다.
// 깨진 자료: 형식 검사나 폴더 교차 검사에 걸리는 폴더는 빼고 넘어가지 않고 `ExamsFolderError`를 던진다(빌드가 실패한다).

/** 읽을 회차 폴더를 바꾸는 환경 변수의 이름. */
export const EXAMS_DIR_ENV = "CONTENT_EXAMS_DIR";

/** 공개 회차의 한 교시. 값은 종목 정의(시험 시간, 문항 수)와 교시 파일(과목)에서 온다. */
export interface RoundSession {
  stage: number;
  period: number;
  /** 시험 시간(분). */
  minutes: number;
  questionCount: number;
  /** 교시 파일의 `subjects`에서 이름과 번호만. 안내 글(`notice`)은 담지 않는다(잠긴 회차의 것도 이 값은 누구에게나 나간다). */
  subjects: readonly Subject[];
  /** 그 해에 교시 이름을 쓰지 않을 때만 있다(`2차 1교시`가 아니라 `2차`로 적는다). 종목 정의의 `byYear`에서 온다. */
  periodNames?: false;
}

/** 공개 회차 하나. */
export interface PublicRound {
  examId: string;
  examName: string;
  publisher: string;
  /** 출처 표시에 적는 종목의 값. */
  attribution: ExamAttribution;
  /** 한 차수만 싣는 종목이면 그 차수. */
  onlyStage?: number;
  year: number;
  /** 회차(제37회의 37). */
  round: number;
  /** 무료 회차인가(그 종목의 공개 회차 가운데 연도가 가장 큰 하나만 true). */
  free: boolean;
  /** 모든 교시의 문항 수 합계. */
  questionCount: number;
  /** 종목 정의에 적힌 순서. */
  sessions: readonly RoundSession[];
}

/** 공개 회차가 하나 이상 있는 종목. */
export interface PublicExam {
  id: string;
  name: string;
  publisher: string;
  /** 한 차수만 싣는 종목이면 그 차수. */
  onlyStage?: number;
  passing: Passing;
  /** 연도가 큰 것부터. */
  rounds: readonly PublicRound[];
}

/** 과목에 딸린 안내 글과 그 과목의 이름·번호. */
export type SubjectNotice = Required<Subject>;

/** 열어도 되는 것으로 판정한 한 교시와 그 문항. 정답은 들어 있지 않다. */
export interface OpenedSession {
  round: PublicRound;
  session: RoundSession;
  /** 번호 순. 교시 파일의 `questions` 그대로다. */
  questions: readonly Question[];
  /** 이 교시의 그림들(바이트가 들어 있다). 그림이 없는 교시에는 없다. */
  figures?: FigureImages;
  /** 안내 글이 있는 과목들. 하나도 없는 교시에는 없다. */
  notices?: readonly SubjectNotice[];
}

/** 열어도 되는 것으로 판정한 문항 하나와 그것이 든 과목의 이름. 정답은 들어 있지 않다. */
export interface OpenedQuestion {
  round: PublicRound;
  session: RoundSession;
  subjectName: string;
  question: Question;
  /** 이 문항이 든 교시의 그림들. 그림이 없는 교시에는 없다. */
  figures?: FigureImages;
  /** 이 문항이 든 과목의 안내 글. 없는 과목에는 없다. */
  notice?: SubjectNotice;
}

/** 잠긴 회차의 주소가 가리키는 자리. 안내 화면이 쓴다. 문항의 글과 정답은 들어 있지 않다. */
export interface LockedPlace {
  exam: PublicExam;
  round: PublicRound;
  session: RoundSession;
}

/** 한 교시의 정답. 문항 번호 순이고, 문항마다 맞는 것으로 치는 보기 번호들이다(하나, 복수 정답, 전항 정답). */
export type SessionAnswers = AnswersFile["sessions"][number]["answers"];

/** 화면에 내지 않는 연도 폴더와 그 까닭. */
export interface UnpublishedRound {
  examId: string;
  year: number;
  reasons: readonly string[];
}

export interface ExamCatalog {
  /** 공개 회차가 있는 종목만. 종목 폴더 이름 순. */
  exams: readonly PublicExam[];
  unpublished: readonly UnpublishedRound[];
}

/** 회차 폴더가 검사에 걸렸을 때 던진다. `lines`는 검사 명령이 찍는 것과 같은 오류 줄이다. */
export class ExamsFolderError extends Error {
  lines: readonly string[];

  constructor(shownDir: string, lines: readonly string[]) {
    super(
      [
        `회차 폴더 ${shownDir}에 어긋난 곳이 ${lines.length}건 있어 화면을 만들지 않습니다.`,
        `npm run content:check -- --dir ${shownDir} 로 같은 줄을 볼 수 있습니다.`,
        ...lines,
      ].join("\n"),
    );
    this.name = "ExamsFolderError";
    this.lines = lines;
  }
}

interface ExamsDir {
  /** 읽을 폴더의 절대 경로. */
  dir: string;
  /** 오류 줄과 알림 줄에 적을 모습. */
  shown: string;
  fromEnv: boolean;
}

function examsDir(): ExamsDir {
  const given = process.env[EXAMS_DIR_ENV];
  if (given === undefined || given === "") {
    return {
      dir: path.join(process.cwd(), "content", "exams"),
      shown: path.join("content", "exams"),
      fromEnv: false,
    };
  }
  return {
    dir: path.resolve(given),
    shown: path.normalize(given).replace(/[\\/]+$/, ""),
    fromEnv: true,
  };
}

function isDirectory(dir: string): boolean {
  try {
    return statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

interface NamedSession {
  /** 파일 이름(`1-1.json`). */
  name: string;
  file: SessionFile;
}

interface YearFolder {
  year: number;
  sessions: NamedSession[];
  answers: AnswersFile | null;
}

/**
 * 연도 폴더를 화면에 내지 않는 까닭. 빈 배열이면 공개 회차다.
 * 종목 정의의 그 해 교시마다 교시 파일이 있고, 그 파일이 모두 `complete: true`이고, 모든 문항이 독립 대조를 마쳤고,
 * 정답 파일이 있고 그것도 독립 대조를 마쳤어야 한다.
 */
function unpublishedReasons(definition: ExamDefinition, folder: YearFolder): string[] {
  const reasons: string[] = [];
  const absent = sessionPlanOf(definition, folder.year).sessions.filter(
    (wanted) =>
      !folder.sessions.some(
        ({ file }) => file.session.stage === wanted.stage && file.session.period === wanted.period,
      ),
  );
  if (absent.length > 0) {
    const list = absent.map((session) => periodLabel(session.stage, session.period)).join(", ");
    reasons.push(`교시 파일이 없는 교시 ${list}`);
  }
  const partial = folder.sessions.filter(({ file }) => !file.complete);
  if (partial.length > 0) {
    reasons.push(`complete가 false인 교시 파일 ${partial.map(({ name }) => name).join(", ")}`);
  }
  const unverified = folder.sessions
    .map(({ name, file }) => ({
      name,
      count: file.questions.filter((question) => question.verification !== "independent").length,
    }))
    .filter(({ count }) => count > 0);
  if (unverified.length > 0) {
    const list = unverified.map(({ name, count }) => `${name}(${count}문항)`).join(", ");
    reasons.push(`독립 대조가 끝나지 않은 문항이 있는 교시 파일 ${list}`);
  }
  if (folder.answers === null) {
    reasons.push(`정답 파일(${ANSWERS_FILE_NAME}) 없음`);
  } else if (folder.answers.verification !== "independent") {
    reasons.push(`정답 파일(${ANSWERS_FILE_NAME})의 독립 대조가 끝나지 않음`);
  }
  return reasons;
}

/**
 * 공개 회차의 값을 만든다. `folder`는 `unpublishedReasons`가 빈 배열인 연도 폴더다.
 * 회차 번호는 교시 파일의 것을 쓴다(폴더 교차 검사를 통과했으므로 같은 폴더의 교시 파일·정답 파일이 모두 같은 값이다).
 */
function publicRound(definition: ExamDefinition, folder: YearFolder): Omit<PublicRound, "free"> {
  const sessions: RoundSession[] = [];
  const plan = sessionPlanOf(definition, folder.year);
  for (const wanted of plan.sessions) {
    const found = folder.sessions.find(
      ({ file }) => file.session.stage === wanted.stage && file.session.period === wanted.period,
    );
    if (found === undefined) continue;
    sessions.push({
      stage: wanted.stage,
      period: wanted.period,
      minutes: wanted.minutes,
      questionCount: wanted.questionCount,
      subjects: found.file.subjects.map(({ name, from, to }) => ({ name, from, to })),
      ...(plan.periodNames === false ? { periodNames: false } : {}),
    });
  }
  return {
    examId: definition.id,
    examName: definition.name,
    publisher: definition.publisher,
    attribution: definition.attribution,
    ...(definition.onlyStage === undefined ? {} : { onlyStage: definition.onlyStage }),
    year: folder.year,
    round: folder.sessions[0].file.exam.round,
    questionCount: sessions.reduce((sum, session) => sum + session.questionCount, 0),
    sessions,
  };
}

interface Loaded {
  catalog: ExamCatalog;
  /** 공개 회차의 교시 파일. 이 모듈 밖으로 내지 않는다(잠긴 회차의 것도 들어 있다). 열쇠는 `fileKey`. */
  files: ReadonlyMap<string, SessionFile>;
  /** 공개 회차의 교시마다 정답. `files`와 같이 잠긴 회차의 것도 들어 있어 이 모듈 밖으로 내지 않는다. */
  answers: ReadonlyMap<string, SessionAnswers>;
}

interface LoadedFolder extends Loaded {
  /** 교시 파일의 그림들. 잠긴 회차의 것도 들어 있어 이 모듈 밖으로 내지 않는다. */
  figures: ReadonlyMap<SessionFile, FigureImages>;
}

function fileKey(examId: string, year: number, session: { stage: number; period: number }): string {
  return `${examId}/${year}/${sessionSegment(session)}`;
}

/** 검사를 통과한 폴더의 파일들로 목록을 만든다. 이 함수는 파일을 읽지 않는다. */
function buildCatalog(entries: readonly FolderEntry[]): Loaded {
  const sessionFiles = new Map<string, SessionFile>();
  const answers = new Map<string, SessionAnswers>();
  const byExam = new Map<string, FolderEntry[]>();
  for (const entry of entries) {
    const id = entry.segments[0];
    byExam.set(id, [...(byExam.get(id) ?? []), entry]);
  }

  const exams: PublicExam[] = [];
  const unpublished: UnpublishedRound[] = [];
  for (const id of Array.from(byExam.keys()).sort()) {
    const files = byExam.get(id) ?? [];
    let definition: ExamDefinition | null = null;
    const years = new Map<number, YearFolder>();
    const yearFolder = (segments: readonly string[]): YearFolder => {
      const year = Number(segments[1]);
      const found = years.get(year);
      if (found !== undefined) return found;
      const made: YearFolder = { year, sessions: [], answers: null };
      years.set(year, made);
      return made;
    };
    for (const entry of files) {
      if (entry.value === null) continue;
      if (entry.kind === "exam") definition = entry.value;
      else if (entry.kind === "session") {
        yearFolder(entry.segments).sessions.push({ name: entry.segments[2], file: entry.value });
      } else yearFolder(entry.segments).answers = entry.value;
    }
    if (definition === null) continue;

    const published: Omit<PublicRound, "free">[] = [];
    for (const folder of Array.from(years.values())) {
      const reasons = unpublishedReasons(definition, folder);
      if (reasons.length > 0) {
        unpublished.push({ examId: id, year: folder.year, reasons });
        continue;
      }
      published.push(publicRound(definition, folder));
      for (const { file } of folder.sessions) sessionFiles.set(fileKey(id, folder.year, file.session), file);
      for (const session of folder.answers?.sessions ?? []) {
        answers.set(fileKey(id, folder.year, session), session.answers);
      }
    }
    if (published.length === 0) continue;

    // 무료 회차는 공개 회차 가운데 연도가 가장 큰 하나다.
    const freeYear = Math.max(...published.map((round) => round.year));
    exams.push({
      id,
      name: definition.name,
      publisher: definition.publisher,
      ...(definition.onlyStage === undefined ? {} : { onlyStage: definition.onlyStage }),
      passing: definition.passing,
      rounds: published
        .map((round) => ({ ...round, free: round.year === freeYear }))
        .sort((a, b) => b.year - a.year),
    });
  }
  unpublished.sort((a, b) => a.examId.localeCompare(b.examId) || a.year - b.year);
  return { catalog: { exams, unpublished }, files: sessionFiles, answers };
}

// 한 빌드에서 이 계층은 쪽마다 여러 번 불린다. 폴더가 그대로면 읽고 검사하는 일을 되풀이하지 않는다.
// 열쇠는 폴더 경로이고, 파일의 경로·크기·고친 때가 하나라도 달라지면 다시 읽는다
// (테스트가 폴더를 바꿔 가며 불러도 앞의 값이 남지 않는다). 던진 오류는 담아 두지 않는다.
const loaded = new Map<string, LoadedFolder & { signature: string }>();

function load(): LoadedFolder {
  const where = examsDir();
  if (where.fromEnv && !isDirectory(where.dir)) {
    throw new ExamsFolderError(where.shown, [`${where.shown}: (폴더): 폴더가 없습니다`]);
  }
  const before = loaded.get(where.dir);
  if (before !== undefined && before.signature === folderSignature(where.dir)) {
    return before;
  }
  const read = readExamsFolder(where.dir, where.shown);
  if (read.problems.length > 0) throw new ExamsFolderError(where.shown, read.problems);
  const built = { ...buildCatalog(read.entries), figures: read.figures };
  for (const round of built.catalog.unpublished) {
    // 경로를 잇는 함수를 쓰지 않고 글자로 잇는다(찍을 글일 뿐인데 빌드가 파일을 여는 자리로 읽어 경고한다).
    const shown = `${where.shown}/${round.examId}/${round.year}`;
    console.log(`알림: ${shown}: 화면에 내지 않는 회차입니다(${round.reasons.join(". ")})`);
  }
  loaded.set(where.dir, { signature: read.signature, ...built });
  return built;
}

/**
 * 회차 폴더를 읽어 종목과 공개 회차의 목록을 낸다.
 * 폴더가 검사에 걸리면 `ExamsFolderError`를 던진다. 환경 변수로 준 폴더가 없을 때도 던진다
 * (검사 명령도 그 폴더를 오류로 본다. 경로를 잘못 적은 빌드가 빈 사이트로 끝나지 않게 한다).
 */
export function loadCatalog(): ExamCatalog {
  return load().catalog;
}

/** 공개 회차가 있는 종목들. */
export function listExams(): readonly PublicExam[] {
  return loadCatalog().exams;
}

/** 주소의 종목 마디(`/<종목>`)로 종목을 찾는다. 없거나 공개 회차가 없으면 null. */
export function findExam(examId: string): PublicExam | null {
  return listExams().find((exam) => exam.id === examId) ?? null;
}

/** 주소의 두 마디(`/<종목>/<연도>`)로 공개 회차를 찾는다. 없으면 null. */
export function findRound(examId: string, year: string): PublicRound | null {
  return findExam(examId)?.rounds.find((round) => String(round.year) === year) ?? null;
}

/** 무료 회차의 교시마다 주소의 세 마디. 교시 쪽, 푸는 화면, 정답 파일이 빌드 때 미리 만들 목록이다. */
export function freeSessionParams(): { exam: string; year: string; session: string }[] {
  return listExams().flatMap((exam) =>
    exam.rounds
      .filter((round) => round.free)
      .flatMap((round) =>
        round.sessions.map((session) => ({
          exam: exam.id,
          year: String(round.year),
          session: sessionSegment(session),
        })),
      ),
  );
}

/** 판정을 마친 교시의 자리. 이것이 있어야 문항과 정답을 꺼낸다. */
type Place = Omit<OpenedSession, "questions" | "figures" | "notices">;

function placeIn(round: PublicRound, segment: string): Place | null {
  const session = round.sessions.find((candidate) => sessionSegment(candidate) === segment);
  return session === undefined ? null : { round, session };
}

/**
 * 주소의 세 마디(`/<종목>/<연도>/<차수>-<교시>`)로 무료 회차의 한 교시를 찾는다. 없는 교시이거나 잠긴 회차면 null이다.
 * `findFree…`가 모두 이 판정을 거친다. 무료인지는 여기서 보고, 부르는 쪽에게 묻지 않는다.
 */
function findFreePlace(examId: string, year: string, segment: string): Place | null {
  const round = findRound(examId, year);
  return round === null || !round.free ? null : placeIn(round, segment);
}

/**
 * 주소의 세 마디로 잠긴 회차의 한 교시를 찾는다. `findLocked…`가 모두 이 판정을 거친다.
 * 이용권으로 열 수 없거나, 없는 교시이거나, 무료 회차면 null이다(무료 회차의 주소는 미리 만든 쪽 하나뿐이다).
 */
function findLockedPlace(
  examId: string,
  year: string,
  segment: string,
  grants: readonly Grant[],
  now: number,
): Place | null {
  const round = findRound(examId, year);
  return round === null || round.free || !canOpen(round, grants, now) ? null : placeIn(round, segment);
}

function sessionAt(place: Place | null): OpenedSession | null {
  if (place === null) return null;
  const { files, figures } = load();
  const file = files.get(fileKey(place.round.examId, place.round.year, place.session));
  if (file === undefined) return null;
  const images = figures.get(file);
  const notices = file.subjects.flatMap(({ name, from, to, notice }) => (notice === undefined ? [] : [{ name, from, to, notice }]));
  return {
    ...place,
    questions: file.questions,
    ...(images === undefined ? {} : { figures: images }),
    ...(notices.length === 0 ? {} : { notices }),
  };
}

function answersAt(place: Place | null): SessionAnswers | null {
  if (place === null) return null;
  return load().answers.get(fileKey(place.round.examId, place.round.year, place.session)) ?? null;
}

/** 그 번호의 문항에 걸리는 안내 글. */
export function noticeFor(notices: readonly SubjectNotice[] | undefined, number: number): SubjectNotice | undefined {
  return notices?.find(({ from, to }) => number >= from && number <= to);
}

/** 번호로 문항 하나를 고른다. `01`은 1번이 아니다. */
function questionIn(found: OpenedSession | null, number: string): OpenedQuestion | null {
  const question = found?.questions.find((candidate) => String(candidate.number) === number);
  if (found === null || question === undefined) return null;
  const { round, session, figures } = found;
  const subject = session.subjects.find(({ from, to }) => question.number >= from && question.number <= to);
  if (subject === undefined) return null;
  const notice = noticeFor(found.notices, question.number);
  return {
    round,
    session,
    subjectName: subject.name,
    question,
    ...(figures === undefined ? {} : { figures }),
    ...(notice === undefined ? {} : { notice }),
  };
}

/** 무료 회차의 한 교시와 그 문항. 없는 교시이거나 잠긴 회차면 null이다. */
export function findFreeSession(examId: string, year: string, segment: string): OpenedSession | null {
  return sessionAt(findFreePlace(examId, year, segment));
}

/** 주소의 네 마디(`/<종목>/<연도>/<차수>-<교시>/<번호>`)로 무료 회차의 문항 하나를 찾는다. 없거나 잠긴 회차면 null이다. */
export function findFreeQuestion(examId: string, year: string, segment: string, number: string): OpenedQuestion | null {
  return questionIn(findFreeSession(examId, year, segment), number);
}

/** 무료 회차의 한 교시의 정답. 없는 교시이거나 잠긴 회차면 null이다. */
export function findFreeAnswers(examId: string, year: string, segment: string): SessionAnswers | null {
  return answersAt(findFreePlace(examId, year, segment));
}

/**
 * 잠긴 회차의 한 교시와 그 문항. 이용권(`grants`)이 `now`(밀리초, `Date.now()`)에 그 회차를 열 때만 준다.
 * 열 수 없거나 없는 교시이거나 무료 회차면 null이고, 그때는 문항에 손대지 않는다.
 */
export function findLockedSession(
  examId: string,
  year: string,
  segment: string,
  grants: readonly Grant[],
  now: number,
): OpenedSession | null {
  return sessionAt(findLockedPlace(examId, year, segment, grants, now));
}

/** 잠긴 회차의 문항 하나. 주는 조건은 `findLockedSession`과 같고, 없는 번호도 null이다. */
export function findLockedQuestion(
  examId: string,
  year: string,
  segment: string,
  number: string,
  grants: readonly Grant[],
  now: number,
): OpenedQuestion | null {
  return questionIn(findLockedSession(examId, year, segment, grants, now), number);
}

/** 잠긴 회차의 한 교시의 정답. 주는 조건은 `findLockedSession`과 같다. */
export function findLockedAnswers(
  examId: string,
  year: string,
  segment: string,
  grants: readonly Grant[],
  now: number,
): SessionAnswers | null {
  return answersAt(findLockedPlace(examId, year, segment, grants, now));
}

/**
 * 잠긴 회차에 있는 주소인가. 있으면 안내 화면이 쓸 종목·회차·교시를 주고, 없는 교시와 번호이거나 무료 회차면 null이다.
 * 이용권을 보지 않으므로 문항에 손대지 않는다. 번호는 종목 정의의 문항 수로만 본다.
 */
export function findLockedAddress(examId: string, year: string, segment: string, number?: string): LockedPlace | null {
  const exam = findExam(examId);
  const round = findRound(examId, year);
  const place = round === null || round.free ? null : placeIn(round, segment);
  if (exam === null || place === null) return null;
  if (number !== undefined) {
    const value = Number(number);
    const exists = Number.isInteger(value) && value >= 1 && value <= place.session.questionCount;
    if (!exists || String(value) !== number) return null;
  }
  return { exam, ...place };
}

/** 무료 회차의 문항마다 주소의 네 마디. 문항 쪽이 빌드 때 미리 만들 목록이다. */
export function freeQuestionParams(): { exam: string; year: string; session: string; number: string }[] {
  return freeSessionParams().flatMap((params) =>
    (findFreeSession(params.exam, params.year, params.session)?.questions ?? []).map(({ number }) => ({
      ...params,
      number: String(number),
    })),
  );
}
