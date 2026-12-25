// @vitest-environment node
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { listJsonFiles, readExamsFolder } from "@/lib/exams/read-folder";
import { checkExamsDir, listJsonFiles as listJsonFilesOfCheck } from "@/scripts/content-files";
import {
  editJson,
  EXAM_ID,
  makeTempRoot,
  makeTwoRounds,
  REAL_EXAMS_DIR,
  remove,
  removeDir,
  truncateHalf,
} from "./helpers";

// 읽기 계층의 폴더 읽기(lib/exams/read-folder.ts)가 내는 오류 줄이 검사 명령
// (`npm run content:check -- --dir <폴더>`, scripts/content-files.ts의 `checkExamsDir`)의 줄과 같은지 본다.
// 같은 일을 두 곳에서 하므로(화면 쪽은 scripts/의 모듈을 빌드에 묶지 못한다) 둘이 어긋나면 여기서 걸린다.

vi.setConfig({ testTimeout: 30_000 });

let root = "";

beforeAll(() => {
  root = makeTempRoot("exams-read-folder");
});

afterAll(() => {
  removeDir(root);
});

/** `lines`: 나와야 하는 오류 줄 수. `"some"`은 하나 이상(줄 수가 검증기의 메시지 낱낱에 달린 꼴). */
const SHAPES: { name: string; apply: (dir: string) => void; lines: number | "some" }[] = [
  { name: "어긋난 곳이 없는 두 회차", apply: () => {}, lines: 0 },
  {
    name: "교시 파일의 회차가 정답 파일과 다르다",
    apply: (dir) =>
      editJson(dir, `${EXAM_ID}/2025/1-1.json`, (draft) => {
        draft.exam.round = 35;
      }),
    lines: 1,
  },
  { name: "JSON이 아닌 파일", apply: (dir) => truncateHalf(dir, `${EXAM_ID}/2026/2-2.json`), lines: 1 },
  { name: "종목 정의가 없다", apply: (dir) => remove(dir, `${EXAM_ID}/exam.json`), lines: 1 },
  {
    name: "kind가 없는 파일과 객체가 아닌 파일",
    apply: (dir) => {
      writeFileSync(path.join(dir, EXAM_ID, "2026", "memo.json"), "{}\n");
      writeFileSync(path.join(dir, EXAM_ID, "list.json"), "[]\n");
    },
    lines: 2,
  },
  {
    name: "회차 폴더 바로 아래의 파일과 자리가 어긋난 교시 파일",
    apply: (dir) => {
      editJson(dir, `${EXAM_ID}/2025/2-2.json`, (draft) => {
        draft.session.period = 1;
      });
      writeFileSync(path.join(dir, "stray.json"), '{ "kind": "exam" }\n');
    },
    lines: "some",
  },
  {
    name: "글 규칙과 구조에 어긋난 문항",
    apply: (dir) =>
      editJson(dir, `${EXAM_ID}/2026/1-1.json`, (draft) => {
        draft.questions[0].choices.pop();
        draft.questions[1].stem = `${draft.questions[1].stem} `;
        draft.subjects[1].to = 79;
      }),
    lines: "some",
  },
  {
    name: "정답 수와 형별이 종목 정의·교시 파일과 다르다",
    apply: (dir) =>
      editJson(dir, `${EXAM_ID}/2026/answers.json`, (draft) => {
        draft.sessions[0].answers.pop();
        draft.sessions[1].form = "A";
        draft.sessions.pop();
      }),
    lines: 3,
  },
];

test.each(SHAPES)("$name: 오류 줄이 검사 명령의 줄과 한 글자도 다르지 않다", ({ name, apply, lines }) => {
  const dir = makeTwoRounds(path.join(root, `s${SHAPES.findIndex((shape) => shape.name === name)}`));
  apply(dir);
  const read = readExamsFolder(dir, dir);
  const check = checkExamsDir(dir, dir);
  expect(read.problems).toEqual(check.problems.map((problem) => problem.line));
  expect(read.entries).toHaveLength(check.files.length);
  if (lines === "some") expect(read.problems.length).toBeGreaterThan(0);
  else expect(read.problems).toHaveLength(lines);
});

test("실제 content/exams/: 오류 줄이 없고 읽은 파일이 검사 명령과 같다", () => {
  const read = readExamsFolder(REAL_EXAMS_DIR, "content/exams");
  const check = checkExamsDir();
  expect(read.problems).toEqual([]);
  expect(check.problems).toEqual([]);
  expect(read.entries.map((entry) => path.join("content/exams", ...entry.segments))).toEqual(check.files);
  expect(listJsonFiles(REAL_EXAMS_DIR)).toEqual(listJsonFilesOfCheck(REAL_EXAMS_DIR));
});

test("없는 폴더와 .json이 아닌 파일은 읽지 않는다", () => {
  expect(listJsonFiles(path.join(root, "no-such-folder"))).toEqual([]);
  const dir = path.join(root, "others");
  mkdirSync(path.join(dir, "a"), { recursive: true });
  writeFileSync(path.join(dir, "a", "note.txt"), "글");
  expect(readExamsFolder(dir, dir)).toMatchObject({ entries: [], problems: [] });
});
