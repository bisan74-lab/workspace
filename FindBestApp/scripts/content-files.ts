import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { validateSessionFile } from "../lib/content/index.ts";

// 교시 파일을 디스크에서 읽어 검사하는 일. 검사 명령(scripts/content-check.ts)과
// 테스트(tests/content/exams.test.ts)가 같이 쓴다. 파일을 읽으므로 화면 쪽 코드(lib/)에 두지 않는다.

/** 저장소 루트. */
export const REPO_ROOT = path.resolve(import.meta.dirname, "..");

/** 실제 콘텐츠 자리. `content/exams/<종목>/<연도>/<차수>-<교시>.json`. */
export const EXAMS_DIR = path.join(REPO_ROOT, "content", "exams");

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

/** 폴더 아래의 모든 `.json` 파일(하위 폴더 포함)을 경로 순으로 돌려준다. 폴더가 없으면 빈 배열. */
export function listJsonFiles(dir: string): string[] {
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
      files.push(...listJsonFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".json")) {
      files.push(full);
    }
  }
  return files.sort();
}

const READ_FAILURES: Record<string, string | undefined> = {
  ENOENT: "파일이 없습니다",
  EISDIR: "파일이 아니라 폴더입니다",
  EACCES: "읽을 권한이 없습니다",
};

/**
 * 파일 하나를 교시 파일로 검사해 오류 줄을 돌려준다. 맞으면 빈 배열이다.
 * 줄은 `<파일 경로>: <path>: <메시지>` 꼴이고, 파일 경로는 `shownPath`를 그대로 쓴다.
 * 읽지 못했거나 JSON이 아니면 path 자리에 `(파일)`을 적는다.
 */
export function checkSessionFileAt(filePath: string, shownPath: string = filePath): string[] {
  let text: string;
  try {
    text = readFileSync(filePath, "utf8");
  } catch (error) {
    const code = errorCode(error);
    const known = code === undefined ? undefined : READ_FAILURES[code];
    const reason = known ?? `읽지 못했습니다(${code ?? "알 수 없는 오류"})`;
    return [`${shownPath}: (파일): ${reason}`];
  }

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return [`${shownPath}: (파일): JSON으로 읽을 수 없습니다(${detail})`];
  }

  const result = validateSessionFile(data);
  if (result.ok) return [];
  return result.errors.map((error) => `${shownPath}: ${error.path}: ${error.message}`);
}
