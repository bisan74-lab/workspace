import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { isRecord, show } from "../content/fields.ts";
import {
  type CheckedContent,
  checkExamsFolder,
  CONTENT_KINDS,
  type ContentKind,
  FILE_PATH,
  type FolderEntry,
} from "../content/folder.ts";
import { type FigureImages, readFigures } from "../content/figures.ts";
import {
  type ContentError,
  validateAnswersFile,
  validateExamDefinition,
  type SessionFile,
  validateSessionFile,
} from "../content/index.ts";

// 회차 폴더를 디스크에서 읽어 검사하는 일. 화면 쪽(빌드)에서 도는 읽기 계층만 쓴다.
// 형식 검사와 폴더 교차 검사는 lib/content/의 검증기 셋과 `checkExamsFolder`가 하고,
// 여기는 폴더를 읽어 그 함수들에 주고 오류 줄을 만든다. 줄의 꼴은 검사 명령
// (`npm run content:check -- --dir <폴더>`)이 찍는 것과 한 글자도 다르지 않게 맞췄다
// (tests/exams/read-folder.test.ts가 두 쪽의 줄을 나란히 견준다).
// 검사 명령이 쓰는 폴더 읽기는 빌드에 묶이지 못하는 자리에 있어 여기에 따로 둔다.

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

function listFiles(dir: string, extensions: readonly string[]): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    if (errorCode(error) === "ENOENT") return [];
    throw error;
  }
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFiles(full, extensions));
    } else if (entry.isFile() && extensions.includes(path.extname(entry.name))) {
      files.push(full);
    }
  }
  return files.sort();
}

/** 폴더 아래의 모든 `.json` 파일(하위 폴더 포함)을 경로 순으로 돌려준다. 폴더가 없으면 빈 배열. */
export function listJsonFiles(dir: string): string[] {
  return listFiles(dir, [".json"]);
}

/**
 * 폴더 아래의 파일들(`.json`과 문항의 그림 `.png`)의 지금 모습(경로, 크기, 고친 때)을 한 문자열로 돌려준다.
 * 읽기 계층이 "지난번에 읽은 뒤로 폴더가 그대로인가"를 가리는 데 쓴다.
 */
export function folderSignature(dir: string): string {
  return listFiles(dir, [".json", ".png"])
    .map((file) => {
      const stat = statSync(file);
      return `${file}\t${stat.size}\t${stat.mtimeMs}`;
    })
    .join("\n");
}

const READ_FAILURES: Record<string, string | undefined> = {
  ENOENT: "파일이 없습니다",
  EISDIR: "파일이 아니라 폴더입니다",
  EACCES: "읽을 권한이 없습니다",
};

type JsonRead = { ok: true; data: unknown } | { ok: false; reason: string };

/** 파일을 읽어 JSON으로 푼다. 읽지 못했거나 JSON이 아니면 까닭을 한 줄로 돌려준다(던지지 않는다). */
function readJsonAt(filePath: string): JsonRead {
  let text: string;
  try {
    text = readFileSync(filePath, "utf8");
  } catch (error) {
    const code = errorCode(error);
    const known = code === undefined ? undefined : READ_FAILURES[code];
    return { ok: false, reason: known ?? `읽지 못했습니다(${code ?? "알 수 없는 오류"})` };
  }
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, reason: `JSON으로 읽을 수 없습니다(${detail})` };
  }
}

function contentKindOf(data: unknown): ContentKind | null {
  if (!isRecord(data)) return null;
  return CONTENT_KINDS.find((kind) => kind === data.kind) ?? null;
}

type KindCheck = { errors: ContentError[] } & CheckedContent;

/**
 * JSON으로 푼 값을 `kind`로 갈라 그 종류의 검증기로 본다(교시 파일·정답 파일·종목 정의).
 * `kind`가 없거나 다른 값이면 오류 한 줄이다(어느 형식으로 볼지 알 수 없어 더 보지 않는다).
 */
function checkByKind(data: unknown): KindCheck {
  const kind = contentKindOf(data);
  if (kind === "session") {
    const result = validateSessionFile(data);
    return { kind, value: result.ok ? result.value : null, errors: result.ok ? [] : result.errors };
  }
  if (kind === "answers") {
    const result = validateAnswersFile(data);
    return { kind, value: result.ok ? result.value : null, errors: result.ok ? [] : result.errors };
  }
  if (kind === "exam") {
    const result = validateExamDefinition(data);
    return { kind, value: result.ok ? result.value : null, errors: result.ok ? [] : result.errors };
  }
  if (!isRecord(data)) {
    const result = validateSessionFile(data);
    return { kind: null, value: null, errors: result.ok ? [] : result.errors };
  }
  const list = CONTENT_KINDS.map((name) => JSON.stringify(name)).join(", ");
  const message = Object.hasOwn(data, "kind")
    ? `${list} 가운데 하나여야 합니다(지금 ${show(data.kind)})`
    : `필요한 키가 없습니다(${list} 가운데 하나를 적습니다)`;
  return { kind: null, value: null, errors: [{ path: "kind", message }] };
}

export interface ExamsFolderRead {
  /** 폴더 아래의 모든 `.json`. 형식 검사를 통과한 것은 `value`에 그 값이 있다. */
  entries: FolderEntry[];
  /** 오류 줄 `<파일 경로>: <path>: <메시지>`. 파일마다의 형식 오류가 먼저, 폴더 교차 검사의 줄이 뒤에 온다. */
  problems: string[];
  /** 그림이 있는 교시 파일의 그림들. */
  figures: ReadonlyMap<SessionFile, FigureImages>;
  /** 읽은 파일들의 지금 모습(`folderSignature`). */
  signature: string;
}

/**
 * 회차 폴더 하나를 읽고 검사한다: 그 아래의 모든 `.json`을 `kind`에 맞는 형식으로 보고,
 * 교시 파일이 가리키는 그림을 읽고, 폴더 교차 검사를 한다.
 * 줄의 파일 경로는 `shownDir` 아래의 경로로 적는다. 오류가 있어도 던지지 않고 줄로 돌려준다.
 */
export function readExamsFolder(dir: string, shownDir: string): ExamsFolderRead {
  const shownAt = (segments: readonly string[]) => path.join(shownDir, ...segments);
  const files = listJsonFiles(dir);
  const signature = folderSignature(dir);
  const problems: string[] = [];
  const entries: FolderEntry[] = [];
  const figures = new Map<SessionFile, FigureImages>();
  for (const file of files) {
    const segments = path.relative(dir, file).split(path.sep);
    const shown = shownAt(segments);
    const read = readJsonAt(file);
    if (!read.ok) {
      problems.push(`${shown}: ${FILE_PATH}: ${read.reason}`);
      entries.push({ segments, kind: null, value: null });
      continue;
    }
    const { errors, ...body } = checkByKind(read.data);
    if (body.kind === "session" && body.value !== null) {
      const read = readFigures(body.value, path.dirname(file));
      errors.push(...read.errors);
      if (read.images.size > 0) figures.set(body.value, read.images);
    }
    for (const error of errors) problems.push(`${shown}: ${error.path}: ${error.message}`);
    entries.push({ segments, ...body });
  }
  for (const problem of checkExamsFolder(entries).problems) {
    problems.push(`${shownAt(problem.segments)}: ${problem.path}: ${problem.message}`);
  }
  return { entries, problems, figures, signature };
}
