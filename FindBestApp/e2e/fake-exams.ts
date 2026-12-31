import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fakePng, figureBlock, figuredChoices } from "../tests/fake-figure.ts";
import type { AnswersFile, SessionFile } from "../lib/content/types.ts";

// 시험에 쓰는 회차 폴더: 저장소의 2026년(무료)과 모두 지어낸 2025년(잠긴 회차).
// 2026년이 없으면 2025년이 가장 최근이라 무료가 된다. 2025년은 열린 회차 목록에 있어 이용권으로 열린다.
// Playwright는 이 파일을 CommonJS로 읽는다. `import.meta`를 쓰지 않는다(`tests/exams/helpers.ts`를 부르지 못하는 까닭도 이것이다).

export const EXAM_ID = "gongin";
export const FREE_YEAR = 2026;
export const LOCKED_YEAR = 2025;

export const LOCKED_SESSIONS = [
  { stage: 1, period: 1, subjects: ["지어낸 과목 가", "지어낸 과목 나"], count: 80 },
  { stage: 2, period: 1, subjects: ["지어낸 과목 다", "지어낸 과목 라"], count: 80 },
  { stage: 2, period: 2, subjects: ["지어낸 과목 마"], count: 40 },
];

/** 지어낸 지문의 앞부분. 과목 이름은 안내에도 나올 수 있으므로 새는지는 문항의 글로 가린다. */
export const stemStart = (stage: number) => `지어낸 ${stage}차 물음`;
export const CHOICE_START = "지어낸 보기";

/** 잠긴 교시마다 1번에 있는 지어낸 그림. */
export const FIGURE_PNG = fakePng();
export const FIGURE_ALT = "지어낸 그림: 가마을과 나시장을 잇는 선 4km.";

/** 잠긴 교시마다 2번 보기에 글과 그림(`가`), 3번 보기에 그림만(`나`) 있다. */
export const FIGURED = [
  { kind: "가", number: 2 },
  { kind: "나", number: 3 },
] as const;
export const CHOICE_FIGURE_MARK = " 잠긴 회차의 표시.";
export const figuredIn = (session: string) =>
  FIGURED.map(({ kind, number }) => ({ number, ...figuredChoices(kind, number, { session, mark: CHOICE_FIGURE_MARK }) }));

const SUBJECT_SIZE = 40;

export function writeFakeExams(from: string, to: string): void {
  const source = path.join(from, EXAM_ID);
  const target = path.join(to, EXAM_ID);
  const locked = path.join(target, String(LOCKED_YEAR));
  mkdirSync(locked, { recursive: true });
  cpSync(path.join(source, "exam.json"), path.join(target, "exam.json"));
  cpSync(path.join(source, String(FREE_YEAR)), path.join(target, String(FREE_YEAR)), { recursive: true });

  const exam = { id: EXAM_ID, name: "공인중개사", year: LOCKED_YEAR, round: 36, publisher: "한국산업인력공단" };
  const file = { artlSeq: 1, download: "지어낸 자료.zip", sha256: "0".repeat(64), pageCount: 16 };
  const write = (name: string, content: SessionFile | AnswersFile) =>
    writeFileSync(path.join(locked, name), JSON.stringify(content));

  const figure = figureBlock(FIGURE_PNG, "figure.png", FIGURE_ALT);
  writeFileSync(path.join(locked, figure.file), FIGURE_PNG);

  for (const { stage, period, subjects, count } of LOCKED_SESSIONS) {
    const figured = figuredIn(`${stage}-${period}`);
    for (const { choiceFigures, pngs } of figured) {
      choiceFigures.forEach(({ file }, i) => writeFileSync(path.join(locked, file), pngs[i]));
    }
    write(`${stage}-${period}.json`, {
      kind: "session",
      schemaVersion: 1,
      exam,
      session: { stage, period, form: "A" },
      source: { ...file, pdf: "지어낸 문제지.pdf" },
      method: "image",
      complete: true,
      subjects: subjects.map((name, i) => ({ name, from: i * SUBJECT_SIZE + 1, to: (i + 1) * SUBJECT_SIZE })),
      questions: Array.from({ length: count }, (_, i) => {
        const found = figured.find(({ number }) => number === i + 1);
        return {
          number: i + 1,
          page: Math.floor(i / 10) + 1,
          verification: "independent" as const,
          stem: `${stemStart(stage)} ${i + 1}이다. 옳은 것은?`,
          blocks: i === 0 ? [figure] : [],
          choices: found?.choices ?? ["가", "나", "다", "라", "마"].map((name) => `${CHOICE_START} ${name}${i + 1}`),
          ...(found === undefined ? {} : { choiceFigures: found.choiceFigures }),
        };
      }),
    });
  }
  write("answers.json", {
    kind: "answers",
    schemaVersion: 1,
    exam,
    source: file,
    method: "image",
    verification: "independent",
    sessions: LOCKED_SESSIONS.map(({ stage, period, count }) => ({
      stage,
      period,
      form: "A",
      answers: Array.from({ length: count }, (_, i) => [(i % 5) + 1]),
    })),
  });
}
