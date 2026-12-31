// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { validateExamDefinition } from "@/lib/content";
import { checkExamsDir, EXAMS_DIR, listJsonFiles } from "@/scripts/content-files";
import { type Draft, EXAM_DEFINITION_PATH, readJson, ROOT } from "./helpers";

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

/** 2016~2014년의 교시 구성: 2차가 120문항 한 교시다(docs/facts.md "2016~2014년 시험 시간"). */
const UNDIVIDED = [
  { stage: 1, period: 1, minutes: 100, questionCount: 80 },
  { stage: 2, period: 1, minutes: 150, questionCount: 120 },
];

test("종목 정의 content/exams/gongin/exam.json: 교시 구성, 시험 시간, 합격 기준, 출처(C-2c 수용 기준 1, C-2j 수용 기준 3)", () => {
  const data = readJson(EXAM_DEFINITION_PATH);
  expect(validateExamDefinition(data)).toEqual({ ok: true, value: data });
  expect(data).toEqual({
    kind: "exam",
    schemaVersion: 1,
    id: "gongin",
    name: "공인중개사",
    publisher: "한국산업인력공단",
    attribution: {
      author: "인문교육출제부",
      archive: "자격별 자료실",
      stageNotes: {
        2: "실제 시험에서 1차와 2차를 함께 본 경우, 1차에 합격하지 못하면 2차는 무효입니다. 여기의 판정에는 넣지 않았습니다.",
      },
    },
    sessions: [
      { stage: 1, period: 1, minutes: 100, questionCount: 80 },
      { stage: 2, period: 1, minutes: 100, questionCount: 80 },
      { stage: 2, period: 2, minutes: 50, questionCount: 40 },
    ],
    byYear: [
      {
        from: 2014,
        to: 2014,
        periodNames: false,
        sessions: UNDIVIDED,
        source: {
          url: "https://www.ebs.co.kr/land/examInfo/announceExam/10000517890",
          checkedOn: "2026-12-25",
          appliesTo: "2014년 제25회",
        },
      },
      {
        from: 2015,
        to: 2015,
        periodNames: false,
        sessions: UNDIVIDED,
        source: {
          url: "https://www.ebs.co.kr/land/examInfo/announceExam/10002048545",
          checkedOn: "2026-12-25",
          appliesTo: "2015년 제26회",
        },
      },
      {
        from: 2016,
        to: 2016,
        periodNames: false,
        sessions: UNDIVIDED,
        source: {
          url: "https://web.archive.org/web/20160813181844/http://www.q-net.or.kr:80/crf002.do?id=crf00201&gSite=L&gId=08",
          checkedOn: "2026-12-25",
          appliesTo: "2016년 제27회",
        },
      },
    ],
    passing: { subjectFullScore: 100, subjectMin: 40, averageMin: 60 },
    source: {
      url: "https://www.q-net.or.kr/crf005.do?id=crf00503s02&gSite=L&gId=08&jmCd=9630&jmInfoDivCcd=B0&jmNm=공인중개사&seriesCd=8",
      checkedOn: "2026-12-24",
      appliesTo: "2026년 제37회",
    },
  });
});

test("종목 정의 content/exams/jutaek/exam.json: 1차만 싣는 종목이고 값이 docs/facts.md의 것이다(S-6)", () => {
  const data = readJson(path.join(EXAMS_DIR, "jutaek", "exam.json")) as Draft;
  expect(validateExamDefinition(data)).toEqual({ ok: true, value: data });
  expect(data).toEqual({
    kind: "exam",
    schemaVersion: 1,
    id: "jutaek",
    name: "주택관리사보",
    publisher: "한국산업인력공단",
    attribution: { author: "인문교육출제부", archive: "자격별 자료실" },
    onlyStage: 1,
    sessions: [
      { stage: 1, period: 1, minutes: 100, questionCount: 80 },
      { stage: 1, period: 2, minutes: 50, questionCount: 40 },
    ],
    passing: { subjectFullScore: 100, subjectMin: 40, averageMin: 60 },
    source: {
      url: "https://www.q-net.or.kr/crf005.do?id=crf00503s02&gSite=L&gId=59&jmCd=9744&jmInfoDivCcd=B0&jmNm=주택관리사보&seriesCd=59",
      checkedOn: "2026-12-29",
      appliesTo: "2026년 제29회",
    },
  });
  const facts = readFileSync(path.join(ROOT, "docs", "facts.md"), "utf8");
  const start = facts.indexOf("\n## 주택관리사보 1차 자료 위치 (S-4)\n");
  expect(start).toBeGreaterThan(-1);
  const section = facts.slice(start + 1).split("\n## ")[0];
  for (const piece of [`\`${data.source.url}\``, `(작성자: ${data.attribution.author})`, data.attribution.archive]) {
    expect(section).toContain(piece);
  }
});

/** 값 안의 모든 글자열. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(strings);
}

/** 수식(`$…$`) 밖 등호의 한쪽만 띈 글인가(글 규칙 3의 26). 글의 끝에 닿은 등호는 견줄 짝이 없어 보지 않는다. */
function lopsidedEquals(text: string): boolean {
  // `\$`는 수식을 여는 표시가 아니라 글자다. 함께 먹지 않으면 `\$` 둘 사이의 글이 수식으로 지워진다.
  return /[^ ]= .| =[^ ]/.test(text.replaceAll(/\\\$|\$[^$]*\$/g, "□"));
}

test("합친 교시 파일에 수식 밖 등호의 한쪽만 띈 글이 없다(C-2m 수용 기준 2)", () => {
  // 재는 함수부터 본다(지어낸 글).
  for (const text of ["가나= 다라", "가나 =다라", "$x$= 가나", "가나 = 다라, 마바= 사아", "\\$70은 가나= 다라이고 \\$90"]) {
    expect(lopsidedEquals(text), text).toBe(true);
  }
  for (const text of ["가나 = 다라", "가나=다라", "$x= 1$ 가나", "가나 = $x$", "가나", "\\$70 = 가나, 다라=\\$90, $x= 1$"]) {
    expect(lopsidedEquals(text), text).toBe(false);
  }

  const found: string[] = [];
  let files = 0;
  for (const file of listJsonFiles(EXAMS_DIR)) {
    const data = readJson(file) as Draft;
    if (data.kind !== "session") continue;
    files += 1;
    for (const question of data.questions) {
      // 글은 적지 않고 자리만 적는다.
      if (strings(question).some(lopsidedEquals)) found.push(`${file}: ${question.number}번`);
    }
  }
  expect(found).toEqual([]);
  expect(files).toBeGreaterThan(0);
});
