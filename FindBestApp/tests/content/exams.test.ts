// @vitest-environment node
import path from "node:path";
import { expect, test } from "vitest";
import { checkSessionFileAt, EXAMS_DIR, listJsonFiles, REPO_ROOT } from "@/scripts/content-files";

// 실제 콘텐츠 자리(content/exams/)의 모든 .json이 형식에 맞는지 본다.
// 어긋나면 `<파일 경로>: <path>: <메시지>` 줄이 그대로 실패 메시지에 나온다.
// 폴더가 없거나 비어 있으면 검사할 것이 없으므로 통과한다(C-4b가 첫 파일을 만든다).

test("content/exams/ 아래의 모든 .json은 교시 파일 형식에 맞는다", () => {
  const lines = listJsonFiles(EXAMS_DIR).flatMap((file) =>
    checkSessionFileAt(file, path.relative(REPO_ROOT, file)),
  );
  if (lines.length > 0) {
    throw new Error(`content/exams/에 형식에 어긋난 곳이 ${lines.length}건 있다\n${lines.join("\n")}`);
  }
  expect(lines).toEqual([]);
});
