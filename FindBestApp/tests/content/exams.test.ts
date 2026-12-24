// @vitest-environment node
import { expect, test } from "vitest";
import { validateExamDefinition } from "@/lib/content";
import { checkExamsDir, EXAMS_DIR, listJsonFiles } from "@/scripts/content-files";
import { EXAM_DEFINITION_PATH, readJson } from "./helpers";

// 실제 콘텐츠 자리(content/exams/)의 모든 .json이 kind에 맞는 형식이고 폴더 교차 검사를 통과하는지 본다
// (교시 파일·정답 파일·종목 정의. `npm run content:check`를 인자 없이 돌릴 때와 같은 검사다).
// 어긋나면 `<파일 경로>: <path>: <메시지>` 줄이 그대로 실패 메시지에 나온다.
// 옮기는 중인 회차(정답 파일이 아직 없거나 교시 파일이 일부만 있다)는 오류가 아니다.

test("content/exams/ 아래의 모든 .json은 형식에 맞고 폴더 교차 검사를 통과한다", () => {
  const check = checkExamsDir();
  const lines = check.problems.map((problem) => problem.line);
  if (lines.length > 0) {
    throw new Error(`content/exams/에 형식에 어긋난 곳이 ${lines.length}건 있다\n${lines.join("\n")}`);
  }
  expect(lines).toEqual([]);
  expect(check.files).toHaveLength(listJsonFiles(EXAMS_DIR).length);
});

test("종목 정의 content/exams/gongin/exam.json: 교시 구성, 시험 시간, 합격 기준, 출처(C-2c 수용 기준 1)", () => {
  const data = readJson(EXAM_DEFINITION_PATH);
  expect(validateExamDefinition(data)).toEqual({ ok: true, value: data });
  expect(data).toEqual({
    kind: "exam",
    schemaVersion: 1,
    id: "gongin",
    name: "공인중개사",
    publisher: "한국산업인력공단",
    sessions: [
      { stage: 1, period: 1, minutes: 100, questionCount: 80 },
      { stage: 2, period: 1, minutes: 100, questionCount: 80 },
      { stage: 2, period: 2, minutes: 50, questionCount: 40 },
    ],
    passing: { subjectFullScore: 100, subjectMin: 40, averageMin: 60 },
    source: {
      url: "https://www.q-net.or.kr/crf005.do?id=crf00503s02&gSite=L&gId=08&jmCd=9630&jmInfoDivCcd=B0&jmNm=공인중개사&seriesCd=8",
      checkedOn: "2026-12-24",
      appliesTo: "2026년 제37회",
    },
  });
});
